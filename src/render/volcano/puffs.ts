import * as THREE from 'three';

const DYNAMIC = ['position', 'aLook', 'aColor'] as const;

/** Fixed-size pool of soft billboards that drift, grow and fade. */
export class PuffPool {
  readonly geometry = new THREE.BufferGeometry();
  private readonly size: number;
  private readonly position: Float32Array;
  /** Size (m), opacity, glow (1 = additive light), random seed. */
  private readonly look: Float32Array;
  private readonly color: Float32Array;
  private readonly velocity: Float32Array;
  /** Age, lifetime, start size, end size, peak opacity. */
  private readonly life: Float32Array;
  private next = 0;

  constructor(size: number) {
    this.size = size;
    this.position = new Float32Array(size * 3);
    this.look = new Float32Array(size * 4);
    this.color = new Float32Array(size * 3);
    this.velocity = new Float32Array(size * 3);
    this.life = new Float32Array(size * 5);
    this.geometry.setAttribute('position', new THREE.BufferAttribute(this.position, 3));
    this.geometry.setAttribute('aLook', new THREE.BufferAttribute(this.look, 4));
    this.geometry.setAttribute('aColor', new THREE.BufferAttribute(this.color, 3));
    DYNAMIC.forEach((k) => (this.geometry.attributes[k] as THREE.BufferAttribute).setUsage(THREE.DynamicDrawUsage));
  }

  /** Starts a puff, replacing the oldest one when the pool is full. */
  spawn(x: number, y: number, z: number, vx: number, vy: number, vz: number, lifetime: number, from: number, to: number, color: [number, number, number], opacity: number, glow: number): void {
    if (this.size === 0) return;
    const i = this.next;
    this.next = (i + 1) % this.size;
    this.position.set([x, y, z], i * 3);
    this.velocity.set([vx, vy, vz], i * 3);
    this.color.set(color, i * 3);
    this.life.set([0, lifetime, from, to, opacity], i * 5);
    this.look.set([from, 0, glow, Math.random()], i * 4);
  }

  clear(): void {
    this.life.fill(0);
    this.look.fill(0);
  }

  update(dt: number): void {
    const { position: p, velocity: v, look, life } = this;
    const slow = Math.exp(-0.8 * dt);
    for (let i = 0; i < this.size; i++) {
      const l = i * 5;
      if (life[l + 1] <= 0) continue;
      life[l] += dt;
      const t = life[l] / life[l + 1];
      if (t >= 1) {
        life[l + 1] = 0;
        look[i * 4 + 1] = 0;
        continue;
      }
      const o = i * 3;
      v[o] *= slow;
      v[o + 2] *= slow;
      p[o] += v[o] * dt;
      p[o + 1] += v[o + 1] * dt;
      p[o + 2] += v[o + 2] * dt;
      look[i * 4] = life[l + 2] + (life[l + 3] - life[l + 2]) * Math.sqrt(t);
      look[i * 4 + 1] = life[l + 4] * Math.min(1, t * 8) * (1 - t);
    }
    DYNAMIC.forEach((k) => (this.geometry.attributes[k].needsUpdate = true));
  }
}

/** Premultiplied blending lets one draw call mix opaque smoke and additive flames. */
export function createPuffMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
    uniforms: { uScale: { value: 500 }, uLight: { value: 1 } },
    vertexShader: `
      uniform float uScale; attribute vec4 aLook; attribute vec3 aColor;
      varying vec4 vLook; varying vec3 vColor;
      void main() {
        vLook = aLook; vColor = aColor;
        vec4 mv = viewMatrix * vec4(position, 1.0);
        gl_PointSize = aLook.y > 0.0 ? clamp(uScale * aLook.x / max(1.0, -mv.z), 1.0, 500.0) : 0.0;
        gl_Position = aLook.y > 0.0 ? projectionMatrix * mv : vec4(2.0, 2.0, 2.0, 1.0);
      }`,
    fragmentShader: `
      uniform float uLight; varying vec4 vLook; varying vec3 vColor;
      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float vnoise(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
      }
      void main() {
        vec2 c = gl_PointCoord - 0.5;
        float n = vnoise(gl_PointCoord * 5.0 + vLook.w * 50.0);
        float a = smoothstep(0.5, 0.15, length(c) + (n - 0.5) * 0.25) * vLook.y;
        if (a < 0.01) discard;
        vec3 smoke = vColor * (0.75 - 0.6 * c.y + (n - 0.5) * 0.5) * uLight;
        vec3 col = mix(smoke, vColor, vLook.z);
        gl_FragColor = vec4(col * a, a * (1.0 - vLook.z));
      }`,
  });
}
