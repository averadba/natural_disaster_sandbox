import * as THREE from 'three';

/**
 * Water rendering (visual layer). The simulated state texture (η, h, u, v per cell)
 * drives vertex displacement, wet/dry masking, colour, foam and overlays, so what you
 * see is always the solver's inundation state. Purely visual additions (detail ripples,
 * foam texture, fresnel sky reflection, specular highlights) never alter the simulation.
 */

const COMMON = /* glsl */ `
  float hash12(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
  }
  float vnoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash12(i), hash12(i + vec2(1.0, 0.0)), u.x), mix(hash12(i + vec2(0.0, 1.0)), hash12(i + vec2(1.0, 1.0)), u.x), u.y);
  }
  vec3 turbo(float x) {
    x = clamp(x, 0.0, 1.0);
    vec4 kr = vec4(0.13572138, 4.61539260, -42.66032258, 132.13108234);
    vec4 kg = vec4(0.09140261, 2.19418839, 4.84296658, -14.18503333);
    vec4 kb = vec4(0.10667330, 12.64194608, -60.58204836, 110.36276771);
    vec2 kr2 = vec2(-152.94239396, 59.28637943);
    vec2 kg2 = vec2(4.27729857, 2.82956604);
    vec2 kb2 = vec2(-89.90310912, 27.34824973);
    vec4 v4 = vec4(1.0, x, x * x, x * x * x);
    vec2 v2 = v4.zw * v4.z;
    return vec3(dot(v4, kr) + dot(v2, kr2), dot(v4, kg) + dot(v2, kg2), dot(v4, kb) + dot(v2, kb2));
  }
`;

const VERTEX_DYNAMIC = /* glsl */ `
  uniform sampler2D uState;
  uniform float uN;
  uniform float uDx;
  uniform float uHalf;
  uniform float uTime;
  uniform float uChop;
  varying vec3 vWorld;
  varying vec3 vNormalW;
  varying float vDepth;
  varying float vSpeed;
  varying float vWet;
  varying float vFoam;
  varying float vLand;
  #include <fog_pars_vertex>

  vec4 st(ivec2 c) {
    int m = int(uN) - 1;
    return texelFetch(uState, clamp(c, ivec2(0), ivec2(m)), 0);
  }

  void main() {
    vec3 p = position;
    ivec2 c = ivec2(clamp(floor((p.xz + uHalf) / uDx), 0.0, uN - 1.0));
    vec4 s = st(c);
    float eta = s.r;
    float h = s.g;
    float wet = step(0.04, h);
    vec4 sl = st(c + ivec2(-1, 0));
    vec4 sr = st(c + ivec2(1, 0));
    vec4 sd = st(c + ivec2(0, -1));
    vec4 su = st(c + ivec2(0, 1));
    float eL = sl.g > 0.04 ? sl.r : eta;
    float eR = sr.g > 0.04 ? sr.r : eta;
    float eD = sd.g > 0.04 ? sd.r : eta;
    float eU = su.g > 0.04 ? su.r : eta;
    vec2 grad = vec2(eR - eL, eU - eD) / (2.0 * uDx);
    vec3 n = normalize(vec3(-grad.x, 1.0, -grad.y));

    float amp = uChop * min(1.0, h / 4.0);
    float w = sin(p.x * 0.045 + uTime * 1.3) * 0.5
            + sin(p.z * 0.06 - uTime * 1.1 + p.x * 0.02) * 0.35
            + sin((p.x + p.z) * 0.11 + uTime * 2.1) * 0.15;
    float y = wet > 0.5 ? eta + w * amp : eta - 0.8;

    float speed = length(s.ba);
    vSpeed = speed;
    vFoam = clamp(smoothstep(4.0, 12.0, speed) * 0.6 + smoothstep(0.09, 0.32, length(grad)) * 0.9, 0.0, 1.0);
    vDepth = h;
    vWet = wet;
    vLand = smoothstep(-0.5, 0.8, eta - h);
    vNormalW = n;
    vec4 world = modelMatrix * vec4(p.x, y, p.z, 1.0);
    vWorld = world.xyz;
    vec4 mvPosition = viewMatrix * world;
    gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
  }
`;

const VERTEX_STATIC = /* glsl */ `
  uniform float uTime;
  uniform float uChop;
  uniform float uDepth;
  varying vec3 vWorld;
  varying vec3 vNormalW;
  varying float vDepth;
  varying float vSpeed;
  varying float vWet;
  varying float vFoam;
  varying float vLand;
  #include <fog_pars_vertex>
  void main() {
    vec3 p = position;
    vec4 world = modelMatrix * vec4(p, 1.0);
    vWorld = world.xyz;
    vNormalW = vec3(0.0, 1.0, 0.0);
    vDepth = uDepth;
    vSpeed = 0.0;
    vWet = 1.0;
    vFoam = 0.0;
    vLand = 0.0;
    vec4 mvPosition = viewMatrix * world;
    gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
  }
`;

const FRAGMENT = /* glsl */ `
  uniform vec3 uSunDir;
  uniform vec3 uSunColor;
  uniform vec3 uSkyTop;
  uniform vec3 uSkyHorizon;
  uniform vec3 uDeep;
  uniform vec3 uShallow;
  uniform vec3 uMud;
  /** 1 = water on land is a mudflow: opaque, brown, with brown froth. */
  uniform float uLahar;
  uniform float uTime;
  uniform int uMode;
  uniform float uOverlayOpacity;
  uniform float uQuality;
  uniform float uShowLine;
  uniform float uLight;
  varying vec3 vWorld;
  varying vec3 vNormalW;
  varying float vDepth;
  varying float vSpeed;
  varying float vWet;
  varying float vFoam;
  varying float vLand;
  #include <fog_pars_fragment>
  ${COMMON}

  void main() {
    if (vWet < 0.5) discard;
    vec2 q = vWorld.xz;
    float t = uTime;
    vec3 N = normalize(vNormalW);
    if (uQuality > 0.0) {
      vec2 d = vec2(cos(q.y * 0.21 + t * 1.7) + 0.6 * cos(q.x * 0.33 - t * 2.3 + q.y * 0.1),
                    sin(q.x * 0.19 + t * 1.4) + 0.6 * sin(q.y * 0.29 + t * 1.9));
      d += (vec2(vnoise(q * 0.5 + t * 0.6), vnoise(q * 0.5 - t * 0.5 + 7.0)) - 0.5) * 1.4 * uQuality;
      N = normalize(N + vec3(d.x, 0.0, d.y) * 0.05 * uQuality);
    }
    vec3 V = normalize(cameraPosition - vWorld);
    float fres = 0.02 + 0.98 * pow(1.0 - max(dot(N, V), 0.0), 5.0);
    vec3 R = reflect(-V, N);
    vec3 sky = mix(uSkyHorizon, uSkyTop, clamp(R.y * 1.6, 0.0, 1.0));
    float dT = 1.0 - exp(-vDepth / 7.0);
    vec3 body = mix(uShallow, uDeep, dT);
    float lahar = uLahar * vLand;
    body = mix(body, uMud, max(vLand * 0.7, lahar));
    float diff = max(dot(N, uSunDir), 0.0);
    vec3 col = body * (0.35 + 0.65 * diff) * uLight;
    col = mix(col, sky, fres * (0.8 - 0.45 * vLand) * (1.0 - 0.6 * lahar));
    float spec = pow(max(dot(R, uSunDir), 0.0), 240.0);
    col += uSunColor * spec * 2.2 * uLight;

    float fn = vnoise(q * 0.32 + vec2(t * 0.35, -t * 0.2)) * 0.6 + vnoise(q * 1.15 - t * 0.7) * 0.4;
    float shore = (1.0 - smoothstep(0.0, 0.45, vDepth)) * 0.4 * (1.0 - 0.75 * vLand);
    float foam = clamp((vFoam * (1.0 - 0.35 * vLand) + shore) * smoothstep(0.38, 0.75, fn + vFoam * 0.3), 0.0, 1.0);
    vec3 froth = mix(vec3(0.92, 0.95, 0.97) * (0.55 + 0.45 * uLight), uMud * 2.2 * uLight, lahar);
    col = mix(col, froth, foam * 0.9);
    float alpha = clamp(0.5 + dT * 0.47 + vLand * 0.25 + foam * 0.4 + fres * 0.25, 0.0, 0.97);
    alpha = mix(alpha, 0.97, lahar);

    if (uMode == 1) {
      // Emphasise inundation over land; offshore water is only lightly tinted.
      vec3 c = turbo(clamp(vDepth / 8.0, 0.0, 1.0));
      float k = uOverlayOpacity * mix(0.18, 1.0, vLand);
      col = mix(col, c, k);
      alpha = max(alpha, k * 0.95);
    } else if (uMode == 2) {
      vec3 c = turbo(clamp(vSpeed / 12.0, 0.0, 1.0));
      col = mix(col, c, uOverlayOpacity);
      alpha = max(alpha, uOverlayOpacity * 0.95);
    }
    if (uShowLine > 0.5) {
      float edge = vLand * (1.0 - smoothstep(0.1, 0.45, vDepth));
      col = mix(col, vec3(1.0, 0.18, 0.25), edge);
      alpha = max(alpha, edge);
    }
    gl_FragColor = vec4(col, alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    #include <fog_fragment>
  }
`;

export interface WaterUniforms {
  [key: string]: THREE.IUniform;
}

function baseUniforms(): WaterUniforms {
  return {
    ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
    uTime: { value: 0 },
    uChop: { value: 0.25 },
    uSunDir: { value: new THREE.Vector3(0.4, 0.8, 0.3).normalize() },
    uSunColor: { value: new THREE.Color(1, 0.95, 0.85) },
    uSkyTop: { value: new THREE.Color(0.32, 0.52, 0.78) },
    uSkyHorizon: { value: new THREE.Color(0.75, 0.85, 0.93) },
    uDeep: { value: new THREE.Color(0.02, 0.12, 0.22) },
    uShallow: { value: new THREE.Color(0.06, 0.42, 0.48) },
    uLahar: { value: 0 },
    uMud: { value: new THREE.Color(0.3, 0.27, 0.18) },
    uMode: { value: 0 },
    uOverlayOpacity: { value: 0.75 },
    uQuality: { value: 1 },
    uShowLine: { value: 0 },
    uLight: { value: 1 },
  };
}

export function createDynamicWaterMaterial(state: THREE.DataTexture, n: number, dx: number, half: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { ...baseUniforms(), uState: { value: state }, uN: { value: n }, uDx: { value: dx }, uHalf: { value: half } },
    vertexShader: VERTEX_DYNAMIC,
    fragmentShader: FRAGMENT,
    transparent: true,
    fog: true,
    depthWrite: true,
  });
}

export function createStaticOceanMaterial(depth: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { ...baseUniforms(), uDepth: { value: depth } },
    vertexShader: VERTEX_STATIC,
    fragmentShader: FRAGMENT,
    transparent: true,
    fog: true,
    depthWrite: true,
  });
}

export function createStateTexture(n: number): THREE.DataTexture {
  const tex = new THREE.DataTexture(new Float32Array(n * n * 4), n, n, THREE.RGBAFormat, THREE.FloatType);
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}
