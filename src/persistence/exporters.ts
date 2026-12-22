import type { SeriesPoint, SimMetrics } from '../engine/analytics/metrics';
import type { Scenario } from './scenario';

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export function downloadText(text: string, filename: string, mime = 'application/json'): void {
  downloadBlob(new Blob([text], { type: mime }), filename);
}

const CSV_COLUMNS: { key: keyof SeriesPoint; header: string }[] = [
  { key: 't', header: 'time_s' },
  { key: 'floodedArea', header: 'flooded_area_ha' },
  { key: 'maxDepth', header: 'max_depth_m' },
  { key: 'inland', header: 'max_inland_distance_m' },
  { key: 'buildingsAffected', header: 'buildings_affected' },
  { key: 'buildingsDestroyed', header: 'buildings_destroyed' },
  { key: 'maxVelocity', header: 'max_velocity_m_s' },
  { key: 'meanVelocity', header: 'mean_velocity_m_s' },
];

const csvNumber = (v: number | undefined): string => (v === undefined ? '' : Number.isInteger(v) ? String(v) : v.toFixed(3));

const STORM_COLUMNS: { key: keyof SeriesPoint; header: string }[] = [
  { key: 'windSpeed', header: 'sustained_wind_m_s' },
  { key: 'gust', header: 'gust_m_s' },
  { key: 'seaLevel', header: 'sea_level_m' },
  { key: 'rainTotal', header: 'rain_total_mm' },
];

const VOLCANO_COLUMNS: { key: keyof SeriesPoint; header: string }[] = [
  { key: 'columnHeight', header: 'column_height_km' },
  { key: 'townAsh', header: 'town_ash_cm' },
  { key: 'lavaArea', header: 'lava_area_ha' },
  { key: 'pdcArea', header: 'pyroclastic_area_ha' },
];

/** Time-series analytics as CSV (one row per sampled second). */
export function seriesToCSV(series: SeriesPoint[]): string {
  const has = (key: keyof SeriesPoint) => series.some((p) => p[key] !== undefined);
  const columns = [...CSV_COLUMNS, ...(has('windSpeed') ? STORM_COLUMNS : []), ...(has('columnHeight') ? VOLCANO_COLUMNS : [])];
  const lines = [columns.map((c) => c.header).join(',')];
  for (const p of series) lines.push(columns.map((c) => csvNumber(p[c.key])).join(','));
  return lines.join('\n') + '\n';
}

export function summaryJSON(scenario: Scenario, metrics: SimMetrics | null, series: SeriesPoint[]): string {
  return JSON.stringify(
    {
      generator: 'TerraForce',
      disclaimer: 'Educational/entertainment simulation. Not a validated prediction, evacuation-planning or emergency-management tool.',
      exportedAt: new Date().toISOString(),
      scenario,
      summary: metrics,
      samples: series.length,
    },
    null,
    2,
  );
}

export function timestamp(): string {
  return new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
}

/** Saves the WebGL canvas as PNG (requires preserveDrawingBuffer). */
export function saveCanvasPNG(canvas: HTMLCanvasElement, filename: string): void {
  canvas.toBlob((blob) => {
    if (blob) downloadBlob(blob, filename);
  }, 'image/png');
}

/** Renders an SVG element (e.g. a Recharts chart) to a PNG download. */
export async function saveSvgAsPNG(svg: SVGSVGElement, filename: string, background = '#0b1324'): Promise<void> {
  const clone = svg.cloneNode(true) as SVGSVGElement;
  const { width, height } = svg.getBoundingClientRect();
  clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  clone.setAttribute('width', String(width));
  clone.setAttribute('height', String(height));
  const data = new XMLSerializer().serializeToString(clone);
  const img = new Image();
  const url = URL.createObjectURL(new Blob([data], { type: 'image/svg+xml;charset=utf-8' }));
  await new Promise<void>((resolve, reject) => {
    img.onload = () => resolve();
    img.onerror = () => reject(new Error('Could not render chart'));
    img.src = url;
  });
  const scale = 2;
  const canvas = document.createElement('canvas');
  canvas.width = width * scale;
  canvas.height = height * scale;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.fillStyle = background;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.scale(scale, scale);
  ctx.drawImage(img, 0, 0, width, height);
  URL.revokeObjectURL(url);
  saveCanvasPNG(canvas, filename);
}

/** Records the canvas to a WebM clip using MediaRecorder, where supported. */
export class CanvasRecorder {
  private recorder: MediaRecorder | null = null;
  private chunks: Blob[] = [];

  static isSupported(): boolean {
    return typeof MediaRecorder !== 'undefined' && typeof HTMLCanvasElement !== 'undefined' && 'captureStream' in HTMLCanvasElement.prototype;
  }

  start(canvas: HTMLCanvasElement, fps = 30): void {
    const stream = canvas.captureStream(fps);
    const types = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm', 'video/mp4'];
    const mimeType = types.find((t) => MediaRecorder.isTypeSupported(t));
    this.chunks = [];
    this.recorder = new MediaRecorder(stream, mimeType ? { mimeType, videoBitsPerSecond: 8_000_000 } : undefined);
    this.recorder.ondataavailable = (e) => {
      if (e.data.size > 0) this.chunks.push(e.data);
    };
    this.recorder.start(500);
  }

  stop(filename: string): Promise<void> {
    return new Promise((resolve) => {
      const rec = this.recorder;
      if (!rec) return resolve();
      rec.onstop = () => {
        const type = rec.mimeType || 'video/webm';
        downloadBlob(new Blob(this.chunks, { type }), filename.replace(/\.webm$/, type.includes('mp4') ? '.mp4' : '.webm'));
        this.chunks = [];
        resolve();
      };
      rec.stop();
      rec.stream.getTracks().forEach((t) => t.stop());
      this.recorder = null;
    });
  }
}
