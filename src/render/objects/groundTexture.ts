import * as THREE from 'three';
import type { World } from '../../engine/environment/types';
import { Noise2D } from '../../core/noise';
import { smoothstep } from '../../core/math';
import { coneFraction } from '../../engine/terrain/volcano';

const SURFACE_COLORS: Record<string, [number, number, number]> = {
  urban: [118, 126, 104],
  grass: [92, 128, 70],
  soil: [128, 110, 82],
  sand: [196, 180, 140],
};

/**
 * Paints the ground texture for the simulation domain: base colours from elevation and
 * surface type at low resolution (smoothly upscaled), then crisp vector layers for
 * fields, parks, plazas, roads, lane markings and the canal.
 */
export function paintGroundTexture(world: World, size: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2D canvas unavailable');
  const L = world.size;
  const toPx = (v: number) => ((v + L / 2) / L) * size;
  const scale = size / L;

  // Base layer at reduced resolution.
  const base = 384;
  const bc = document.createElement('canvas');
  bc.width = base;
  bc.height = base;
  const bctx = bc.getContext('2d');
  if (!bctx) throw new Error('2D canvas unavailable');
  const img = bctx.createImageData(base, base);
  const noise = new Noise2D(`${world.config.seed}:ground`);
  const land = SURFACE_COLORS[world.config.surfaceType] ?? SURFACE_COLORS.grass;
  for (let py = 0; py < base; py++) {
    for (let px = 0; px < base; px++) {
      const x = -L / 2 + ((px + 0.5) / base) * L;
      const z = -L / 2 + ((py + 0.5) / base) * L;
      const h = world.terrain.height(x, z);
      const d = world.terrain.shoreDistance(x, z);
      const n = noise.fbm(x / 90, z / 90, 3) * 0.5 + 0.5;
      let r: number;
      let g: number;
      let b: number;
      if (h < -0.5) {
        const t = Math.min(1, -h / 25);
        r = 170 - 110 * t; g = 160 - 90 * t; b = 120 - 50 * t; // seabed sand → dark
      } else if (d < 45 || h < 1.2) {
        r = 214; g = 197; b = 154; // beach
        if (h < 0.3) { r -= 30; g -= 30; b -= 25; }
      } else {
        const highland = Math.min(1, Math.max(0, (h - 18) / 30));
        r = land[0] * (0.85 + 0.3 * n) * (1 - highland) + 110 * highland;
        g = land[1] * (0.85 + 0.3 * n) * (1 - highland) + 118 * highland;
        b = land[2] * (0.85 + 0.3 * n) * (1 - highland) + 92 * highland;
      }
      if (world.volcano && h > 1.2) {
        // Forest floor low on the cone, bare dark rock and cinders above.
        const s = coneFraction(world.volcano, x, z);
        const forest = smoothstep(1, 0.8, s) * 0.8;
        const rock = smoothstep(0.72, 0.45, s + 0.12 * (n - 0.5));
        const mix = (c: number, f: number, k: number) => (c + (f - c) * forest) * (1 - rock) + k * (0.75 + 0.5 * n) * rock;
        r = mix(r, 72, 78);
        g = mix(g, 88, 68);
        b = mix(b, 52, 62);
      }
      const o = (py * base + px) * 4;
      img.data[o] = r;
      img.data[o + 1] = g;
      img.data[o + 2] = b;
      img.data[o + 3] = 255;
    }
  }
  bctx.putImageData(img, 0, 0);
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(bc, 0, 0, size, size);

  const rect = (x: number, z: number, w: number, d: number) => ctx.fillRect(toPx(x - w / 2), toPx(z - d / 2), w * scale, d * scale);

  for (const f of world.fields) {
    ctx.fillStyle = f.color;
    rect(f.x, f.z, f.w, f.d);
    ctx.strokeStyle = 'rgba(60,50,30,0.25)';
    ctx.lineWidth = Math.max(1, 0.6 * scale);
    for (let s = -f.w / 2 + 3; s < f.w / 2; s += 4) {
      ctx.beginPath();
      ctx.moveTo(toPx(f.x + s), toPx(f.z - f.d / 2));
      ctx.lineTo(toPx(f.x + s), toPx(f.z + f.d / 2));
      ctx.stroke();
    }
  }
  ctx.fillStyle = '#a7a59d';
  for (const p of world.plazas) rect(p.x, p.z, p.w, p.d);
  ctx.fillStyle = '#4f7a3a';
  for (const p of world.parks) rect(p.x, p.z, p.w, p.d);
  ctx.fillStyle = 'rgba(70,110,50,0.6)';
  for (const p of world.parks) rect(p.x, p.z, p.w * 0.8, p.d * 0.8);

  // Roads: sidewalk, asphalt, markings.
  ctx.lineCap = 'butt';
  const strokeRoads = (color: string, extra: number, filter?: (k: string) => boolean) => {
    ctx.strokeStyle = color;
    for (const r of world.roads) {
      if (filter && !filter(r.kind)) continue;
      ctx.lineWidth = (r.width + extra) * scale;
      ctx.beginPath();
      ctx.moveTo(toPx(r.x1), toPx(r.z1));
      ctx.lineTo(toPx(r.x2), toPx(r.z2));
      ctx.stroke();
    }
  };
  strokeRoads('#b9b5aa', 5, (k) => k !== 'rural');
  strokeRoads('#3b3f45', 0, (k) => k !== 'rural');
  strokeRoads('#7a6a52', 0, (k) => k === 'rural');
  ctx.setLineDash([3 * scale, 4 * scale]);
  ctx.strokeStyle = 'rgba(240,220,140,0.85)';
  for (const r of world.roads) {
    if (r.kind === 'street' || r.kind === 'rural') continue;
    ctx.lineWidth = Math.max(1, 0.35 * scale);
    ctx.beginPath();
    ctx.moveTo(toPx(r.x1), toPx(r.z1));
    ctx.lineTo(toPx(r.x2), toPx(r.z2));
    ctx.stroke();
  }
  ctx.setLineDash([]);

  if (world.canal) {
    ctx.strokeStyle = '#6f6a5e';
    ctx.lineWidth = (world.canal.width + 6) * scale;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    world.canal.points.forEach((p, i) => (i === 0 ? ctx.moveTo(toPx(p.x), toPx(p.z)) : ctx.lineTo(toPx(p.x), toPx(p.z))));
    ctx.stroke();
  }
  ctx.fillStyle = '#8e8a80';
  for (const b of world.bridges) rect(b.x, b.z, b.w, b.d);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  return tex;
}
