import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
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
        },
        vertexShader: `
          varying vec3 vDir;
          void main() {
            vDir = normalize(position);
            vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
            gl_Position = p.xyww;
          }`,
        fragmentShader: `
          uniform vec3 uTop; uniform vec3 uHorizon; uniform vec3 uSunDir; uniform vec3 uSunColor; uniform float uSunStrength;
          varying vec3 vDir;
          void main() {
            vec3 d = normalize(vDir);
            float h = clamp(d.y, -0.2, 1.0);
            vec3 col = mix(uHorizon, uTop, pow(max(h, 0.0), 0.55));
            col = mix(col, uHorizon * 0.8, smoothstep(0.0, -0.2, h));
            float s = max(dot(d, normalize(uSunDir)), 0.0);
            col += uSunColor * (pow(s, 900.0) * 6.0 + pow(s, 12.0) * 0.25) * uSunStrength;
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
  return <mesh geometry={geometry} material={material} renderOrder={-1} frustumCulled={false} />;
}
