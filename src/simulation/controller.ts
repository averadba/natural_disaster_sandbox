import { generateWorld } from '../engine/environment/generate';
import { rasterizeWorld } from '../engine/environment/rasterize';
import { useConfig } from '../state/configStore';
import { useSettings } from '../state/settingsStore';
import { useSim } from '../state/simStore';
import { audioEngine } from '../audio/AudioEngine';
import type { SimSnapshot } from '../disasters/types';
import { SimulationClient } from './SimulationClient';
import { runtime } from './runtime';

/** Identifies the disaster and parameters a simulation was created with. */
function runKey(): string {
  const { disaster, params } = useConfig.getState();
  return JSON.stringify([disaster, params]);
}

/**
 * Orchestrates environment generation and the simulation lifecycle:
 *   generating → ready → running ⇄ paused → completed
 * The renderer calls `pump(delta)` once per frame while running.
 */
class SimulationController {
  private client: SimulationClient | null = null;
  private inflight = false;
  private pendingSim = 0;
  private token = 0;
  private lastTimePush = 0;
  private initKey = '';
  private regenTimer: ReturnType<typeof setTimeout> | null = null;
  private initTimer: ReturnType<typeof setTimeout> | null = null;

  private getClient(): SimulationClient {
    if (!this.client) {
      this.client = new SimulationClient();
      useSim.setState({ usingWorker: this.client.usingWorker });
    }
    return this.client;
  }

  /** Regenerates the procedural world from the current environment config and re-initialises the run. */
  async regenerate(): Promise<void> {
    const token = ++this.token;
    useSim.setState({ status: 'generating', error: null });
    // Yield so the UI can show the generating state.
    await new Promise((r) => setTimeout(r, 16));
    if (token !== this.token) return;
    try {
      const { environment } = useConfig.getState();
      const world = generateWorld(environment);
      const simWorld = rasterizeWorld(world, useSettings.getState().graphics.waterGrid);
      runtime.world = world;
      runtime.simWorld = simWorld;
      runtime.snapshot = null;
      runtime.maxDepth = null;
      useSim.setState((s) => ({ worldVersion: s.worldVersion + 1 }));
      await this.initSimulation(token);
    } catch (err) {
      if (token !== this.token) return;
      useSim.setState({ status: 'error', error: err instanceof Error ? err.message : String(err) });
    }
  }

  /** (Re)creates the simulation for the current world and parameters at t = 0. */
  async initSimulation(token = ++this.token): Promise<void> {
    const simWorld = runtime.simWorld;
    if (!simWorld) return this.regenerate();
    const { disaster, params, environment } = useConfig.getState();
    const { graphics } = useSettings.getState();
    this.inflight = false;
    this.pendingSim = 0;
    try {
      const res = await this.getClient().init(disaster, simWorld, params, environment, { debrisLimit: graphics.debrisLimit });
      if (token !== this.token) return;
      this.initKey = runKey();
      this.applySnapshot(res.snapshot, true);
      useSim.setState((s) => ({
        status: 'ready',
        time: 0,
        series: [],
        metrics: res.snapshot.metrics,
        markers: res.markers,
        dt: res.dt,
        duration: params.duration,
        runId: s.runId + 1,
        error: null,
      }));
    } catch (err) {
      if (token !== this.token) return;
      useSim.setState({ status: 'error', error: err instanceof Error ? err.message : String(err) });
    }
  }

  async start(): Promise<void> {
    audioEngine.ensureStarted();
    audioEngine.configure(useSettings.getState().audio);
    const { status } = useSim.getState();
    if (status === 'completed' || (status === 'ready' && this.initKey !== runKey())) {
      await this.initSimulation();
    }
    if (useSim.getState().status === 'ready') useSim.setState({ status: 'running' });
  }

  pause(): void {
    if (useSim.getState().status === 'running') useSim.setState({ status: 'paused' });
  }

  resume(): void {
    audioEngine.ensureStarted();
    if (useSim.getState().status === 'paused') useSim.setState({ status: 'running' });
  }

  /** Restarts the run from t = 0 on the same environment and starts playing. */
  async restart(): Promise<void> {
    await this.initSimulation();
    await this.start();
  }

  /** Regenerates the environment (applying any pending environment edits); does not auto-start. */
  async resetEnvironment(): Promise<void> {
    await this.regenerate();
  }

  /** Debounced reactions to configuration edits made while not running. */
  scheduleRegenerate(): void {
    if (this.regenTimer) clearTimeout(this.regenTimer);
    this.regenTimer = setTimeout(() => void this.regenerate(), 350);
  }

  scheduleReinit(): void {
    if (this.initTimer) clearTimeout(this.initTimer);
    this.initTimer = setTimeout(() => void this.initSimulation(), 250);
  }

  /** Called every rendered frame with real elapsed seconds. */
  pump(delta: number): void {
    const sim = useSim.getState();
    if (sim.status !== 'running') return;
    this.pendingSim += Math.min(delta, 0.1) * sim.speed;
    if (this.inflight || !this.client) return;
    const seconds = Math.min(this.pendingSim, 2);
    this.pendingSim = 0;
    this.inflight = true;
    const token = this.token;
    this.client
      .advance(seconds)
      .then((snap) => {
        if (token !== this.token) return;
        this.inflight = false;
        this.applySnapshot(snap, false);
      })
      .catch((err: unknown) => {
        if (token !== this.token) return;
        this.inflight = false;
        useSim.setState({ status: 'error', error: err instanceof Error ? err.message : String(err) });
      });
  }

  private applySnapshot(snap: SimSnapshot, initial: boolean): void {
    runtime.snapshot = snap;
    runtime.snapshotVersion++;
    runtime.buildingDamage = snap.buildingDamage;
    if (snap.volcano?.ash || (initial && !snap.volcano)) {
      runtime.ash = snap.volcano?.ash ?? null;
      runtime.ashVersion++;
    }
    if (snap.maxDepth) {
      runtime.maxDepth = snap.maxDepth;
      runtime.maxDepthVersion++;
    }
    if (initial) {
      audioEngine.setWind(0);
      return;
    }
    const store = useSim.getState();
    const patch: Partial<ReturnType<typeof useSim.getState>> = {};
    if (snap.metrics) {
      patch.metrics = snap.metrics;
      const m = snap.metrics;
      audioEngine.setWind(snap.weather ? Math.min(1, snap.weather.gust / 80) : 0);
      const eruption = snap.volcano ? 0.2 * snap.volcano.effusion + 0.6 * snap.volcano.explosivity + (m.volcano?.pdcActive ? 0.4 : 0) : 0;
      audioEngine.setIntensity(Math.min(1, m.floodedPct / 25 + m.maxVelocity / 30 + eruption));
    }
    if (snap.newSeries.length) patch.series = [...store.series, ...snap.newSeries];
    if (snap.time - this.lastTimePush > 0.2 || snap.time < this.lastTimePush) {
      patch.time = snap.time;
      patch.computeMs = snap.computeMs;
      this.lastTimePush = snap.time;
    }
    for (const e of snap.events) {
      if (e.type === 'wave') {
        store.pushToast(`Wave ${e.index + 1} reaching the coast`, 'warn');
        audioEngine.burst('impact', 0.8);
      } else if (e.type === 'phase') {
        store.pushToast(e.label, e.tone);
        if (snap.volcano && e.tone === 'danger') audioEngine.burst('impact', 1.4);
      } else if (e.type === 'landfall') {
        store.pushToast('Water has reached inland areas', 'danger');
        audioEngine.burst('impact', 1.2);
      } else if (e.type === 'collapse') {
        audioEngine.burst('collapse', 1);
      } else if (e.type === 'completed') {
        audioEngine.setWind(0);
        patch.status = 'completed';
        patch.time = snap.time;
        store.pushToast('Simulation complete — see the analytics panel', 'success');
      }
    }
    useSim.setState(patch);
  }

  dispose(): void {
    this.token++;
    this.client?.dispose();
    this.client = null;
  }
}

export const controller = new SimulationController();

/** Wires configuration/settings stores to the controller. Returns an unsubscribe function. */
export function bindController(): () => void {
  let prevEnv = JSON.stringify(useConfig.getState().environment);
  let prevParams = runKey();
  let prevGrid = useSettings.getState().graphics.waterGrid;
  let prevDebris = useSettings.getState().graphics.debrisLimit;
  const unsubConfig = useConfig.subscribe((s) => {
    const env = JSON.stringify(s.environment);
    const params = runKey();
    const status = useSim.getState().status;
    const idle = status === 'ready' || status === 'completed' || status === 'error' || status === 'generating';
    if (env !== prevEnv) {
      prevEnv = env;
      prevParams = params;
      if (idle) controller.scheduleRegenerate();
      return;
    }
    if (params !== prevParams) {
      prevParams = params;
      if (idle) controller.scheduleReinit();
    }
  });
  const unsubSettings = useSettings.subscribe((s) => {
    audioEngine.configure(s.audio);
    if (s.graphics.waterGrid !== prevGrid || s.graphics.debrisLimit !== prevDebris) {
      prevGrid = s.graphics.waterGrid;
      prevDebris = s.graphics.debrisLimit;
      const status = useSim.getState().status;
      if (status !== 'running' && status !== 'paused') controller.scheduleRegenerate();
    }
  });
  return () => {
    unsubConfig();
    unsubSettings();
  };
}
