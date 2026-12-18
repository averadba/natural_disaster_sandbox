import type { EnvironmentConfig } from '../engine/environment/types';
import type { SimWorld } from '../engine/environment/rasterize';
import type { SimSnapshot, SimulationOptions } from '../disasters/types';
import type { TsunamiParams } from '../disasters/tsunami/params';
import type { WorkerRequest, WorkerResponse } from '../workers/protocol';
import { TsunamiSimulation } from '../disasters/tsunami/TsunamiSimulation';

export interface InitResult {
  dt: number;
  crestTimes: number[];
  snapshot: SimSnapshot;
}

/**
 * Main-thread facade over the simulation worker. Falls back to running the engine
 * synchronously on the main thread if Web Workers are unavailable.
 */
export class SimulationClient {
  private worker: Worker | null = null;
  private fallback: TsunamiSimulation | null = null;
  private nextId = 1;
  private pending = new Map<number, { resolve: (r: WorkerResponse) => void; reject: (e: Error) => void }>();
  readonly usingWorker: boolean;

  constructor() {
    let w: Worker | null;
    try {
      w = new Worker(new URL('../workers/simulation.worker.ts', import.meta.url), { type: 'module', name: 'terraforce-sim' });
      w.onmessage = (ev: MessageEvent<WorkerResponse>) => this.onMessage(ev.data);
      w.onerror = (ev) => {
        const err = new Error(ev.message || 'Simulation worker error');
        this.pending.forEach((p) => p.reject(err));
        this.pending.clear();
      };
    } catch {
      w = null;
    }
    this.worker = w;
    this.usingWorker = w !== null;
  }

  private onMessage(msg: WorkerResponse): void {
    const p = this.pending.get(msg.id);
    if (!p) return;
    this.pending.delete(msg.id);
    if (msg.type === 'error') p.reject(new Error(msg.message));
    else p.resolve(msg);
  }

  private request(req: WorkerRequest): Promise<WorkerResponse> {
    const worker = this.worker;
    if (!worker) return Promise.reject(new Error('No worker'));
    return new Promise((resolve, reject) => {
      this.pending.set(req.id, { resolve, reject });
      worker.postMessage(req);
    });
  }

  async init(world: SimWorld, params: TsunamiParams, environment: EnvironmentConfig, options: SimulationOptions): Promise<InitResult> {
    if (this.worker) {
      const res = await this.request({ type: 'init', id: this.nextId++, world, params, environment, options });
      if (res.type !== 'ready') throw new Error('Unexpected worker response');
      return { dt: res.dt, crestTimes: res.crestTimes, snapshot: res.snapshot };
    }
    this.fallback = new TsunamiSimulation(world, params, environment, options);
    this.fallback.metrics();
    return { dt: this.fallback.dt, crestTimes: this.fallback.schedule.crestTimes, snapshot: this.fallback.snapshot() };
  }

  async advance(seconds: number): Promise<SimSnapshot> {
    if (this.worker) {
      const res = await this.request({ type: 'advance', id: this.nextId++, seconds });
      if (res.type !== 'snapshot') throw new Error('Unexpected worker response');
      return res.snapshot;
    }
    if (!this.fallback) throw new Error('Simulation not initialised');
    this.fallback.advance(seconds);
    return this.fallback.snapshot();
  }

  dispose(): void {
    this.pending.forEach((p) => p.reject(new Error('disposed')));
    this.pending.clear();
    this.worker?.terminate();
    this.worker = null;
    this.fallback?.dispose();
    this.fallback = null;
  }
}
