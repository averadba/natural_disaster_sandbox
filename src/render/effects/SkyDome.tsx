import { useEffect, useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { runtime } from '../../simulation/runtime';
import type { AtmosphereState } from '../scene/atmosphere';

/**
 * Gradient sky dome with sun disc and glow (procedural; no textures). Colours come from the
 * atmosphere model so sky, fog and water reflections stay consistent.
 */
export function SkyDome({ atmosphere }: { atmosphere: AtmosphereState }) {
  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        side: THREE.BackSide,
        depthWrite: false,
        fog: false,
        uniforms: {
          uTop: { value: new THREE.Color() },
          uHorizon: { value: new THREE.Color() },
          uSunDir: { value: new THREE.Vector3() },
          uSunColor: { value: new THREE.Color() },
          uSunStrength: { value: 1 },
          uDim: { value: 0 },
        },
        vertexShader: `
          varying vec3 vDir;
          void main() {
            vDir = normalize(position);
            vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
            gl_Position = p.xyww;
          }`,
        fragmentShader: `
          uniform vec3 uTop; uniform vec3 uHorizon; uniform vec3 uSunDir; uniform vec3 uSunColor; uniform float uSunStrength; uniform float uDim;
          varying vec3 vDir;
          void main() {
            vec3 d = normalize(vDir);
            float h = clamp(d.y, -0.2, 1.0);
            vec3 col = mix(uHorizon, uTop, pow(max(h, 0.0), 0.55));
            col = mix(col, uHorizon * 0.8, smoothstep(0.0, -0.2, h));
            float s = max(dot(d, normalize(uSunDir)), 0.0);
            col += uSunColor * (pow(s, 900.0) * 6.0 + pow(s, 12.0) * 0.25) * uSunStrength;
            // Ash haze, slightly brighter near the horizon.
            col = mix(col, vec3(0.17, 0.155, 0.145) * (0.3 + 0.7 * uSunStrength) * (1.0 - 0.45 * clamp(d.y * 2.0, 0.0, 1.0)), uDim * 0.97);
            gl_FragColor = vec4(col, 1.0);
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
          }`,
      }),
    [],
  );
  const geometry = useMemo(() => new THREE.SphereGeometry(18000, 32, 16), []);
  useEffect(() => () => { material.dispose(); geometry.dispose(); }, [material, geometry]);
  useEffect(() => {
    (material.uniforms.uTop.value as THREE.Color).copy(atmosphere.skyTop);
    (material.uniforms.uHorizon.value as THREE.Color).copy(atmosphere.horizon);
    (material.uniforms.uSunDir.value as THREE.Vector3).copy(atmosphere.sunDir);
    (material.uniforms.uSunColor.value as THREE.Color).copy(atmosphere.sunColor);
    material.uniforms.uSunStrength.value = atmosphere.light;
  }, [atmosphere, material]);
  useFrame(() => {
    material.uniforms.uDim.value = runtime.dim;
  });
  return <mesh geometry={geometry} material={material} renderOrder={-1} frustumCulled={false} />;
}
