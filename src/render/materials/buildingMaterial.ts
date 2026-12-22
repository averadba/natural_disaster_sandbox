import * as THREE from 'three';
import { ASH_GLSL, ashCover } from './ashUniforms';

/**
 * Building material: MeshStandardMaterial extended (onBeforeCompile) with a procedural
 * façade — window grid in object space scaled by the instance size, plus lit windows at night.
 * No textures are loaded.
 */
export interface BuildingMaterialOptions {
  /** Fraction (0..1) of the unit-height geometry that is wall (rest is roof). */
  wallTop: number;
  floorHeight: number;
  windowWidth: number;
}

export function createBuildingMaterial(opts: BuildingMaterialOptions): THREE.MeshStandardMaterial & { userData: { uNight: { value: number } } } {
  const mat = new THREE.MeshStandardMaterial({ roughness: 0.75, metalness: 0.05 });
  const uNight = { value: 0 };
  mat.userData.uNight = uNight;
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uNight = uNight;
    shader.uniforms.uAsh = ashCover;
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vFacade;
        varying vec3 vFacadeN;
        varying float vSeed;
        varying float vHeight;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        #ifdef USE_INSTANCING
          vec3 instScale = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
          vSeed = float(gl_InstanceID);
        #else
          vec3 instScale = vec3(1.0);
          vSeed = 0.0;
        #endif
        vFacade = position * instScale;
        vFacadeN = normal;
        vHeight = instScale.y;`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uNight;
        uniform float uAsh;
        varying vec3 vFacade;
        varying vec3 vFacadeN;
        varying float vSeed;
        varying float vHeight;
        float bHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        float isWall = 1.0 - step(0.5, abs(vFacadeN.y));
        float fu = abs(vFacadeN.x) > 0.5 ? vFacade.z : vFacade.x;
        float fv = vFacade.y;
        vec2 cellW = vec2(fu / ${opts.windowWidth.toFixed(2)}, fv / ${opts.floorHeight.toFixed(2)});
        vec2 fw = fract(cellW);
        float win = step(0.2, fw.x) * step(fw.x, 0.8) * step(0.3, fw.y) * step(fw.y, 0.82);
        win *= isWall * step(1.0, cellW.y) * step(fv, vHeight * ${opts.wallTop.toFixed(2)} - 0.6);
        float lit = step(0.55, bHash(floor(cellW) + vSeed * 7.13));
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.1, 0.14, 0.2) + 0.12 * lit * uNight, win * 0.82);
        float roofDark = step(0.5, vFacadeN.y) * 0.12;
        diffuseColor.rgb *= 1.0 - roofDark;
        diffuseColor.rgb = mix(diffuseColor.rgb, ${ASH_GLSL}, uAsh * (0.12 + 0.83 * smoothstep(0.2, 0.55, vFacadeN.y)));`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        totalEmissiveRadiance += vec3(1.0, 0.78, 0.45) * win * lit * uNight * 1.4;`,
      );
  };
  return mat as THREE.MeshStandardMaterial & { userData: { uNight: { value: number } } };
}
