import * as THREE from 'three';
import { ASH_GLSL, ashCover } from './ashUniforms';

export interface SwayUniforms {
  /** Horizontal wind (m/s). */
  uWind: { value: THREE.Vector2 };
  uTime: { value: number };
}

export function createSwayUniforms(): SwayUniforms {
  return { uWind: { value: new THREE.Vector2() }, uTime: { value: 0 } };
}

/**
 * Bends instanced vegetation downwind, more towards the top, with gusty oscillation.
 * Needs a per-instance `aBaseY` attribute holding the ground height. Visual effect only.
 */
export function applyWindSway(material: THREE.Material, uniforms: SwayUniforms): void {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uWind = uniforms.uWind;
    shader.uniforms.uTime = uniforms.uTime;
    shader.uniforms.uAsh = ashCover;
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uAsh;')
      .replace('#include <color_fragment>', `#include <color_fragment>\ndiffuseColor.rgb = mix(diffuseColor.rgb, ${ASH_GLSL}, uAsh * 0.75);`);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform vec2 uWind; uniform float uTime; attribute float aBaseY;')
      .replace(
        '#include <project_vertex>',
        `vec4 mvPosition = instanceMatrix * vec4(transformed, 1.0);
        float swayHeight = clamp(mvPosition.y - aBaseY, 0.0, 20.0);
        float swayPhase = uTime * 4.0 + instanceMatrix[3].x * 0.05 + instanceMatrix[3].z * 0.05;
        mvPosition.xz += uWind * swayHeight * swayHeight * 0.0005 * (1.0 + 0.25 * sin(swayPhase) + 0.1 * sin(swayPhase * 2.7));
        mvPosition = modelViewMatrix * mvPosition;
        gl_Position = projectionMatrix * mvPosition;`,
      );
  };
  material.customProgramCacheKey = () => 'wind-sway';
}
