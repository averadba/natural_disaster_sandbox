/// <reference lib="webworker" />
import { tsunamiModule } from '../disasters/tsunami';
import { TsunamiSimulation } from '../disasters/tsunami/TsunamiSimulation';
import { snapshotTransferables, type WorkerRequest, type WorkerResponse } from './protocol';

/**
 * Simulation worker: runs the water solver, damage and debris engines off the main
 * thread and streams packed snapshots back using transferable buffers.
 * Uses only plain postMessage (no SharedArrayBuffer), so it works on GitHub Pages.
 */
declare const self: DedicatedWorkerGlobalScope;

let sim: TsunamiSimulation | null = null;

function post(msg: WorkerResponse, transfer: Transferable[] = []): void {
  self.postMessage(msg, transfer);
}

self.onmessage = (ev: MessageEvent<WorkerRequest>) => {
  const req = ev.data;
  try {
    switch (req.type) {
      case 'init': {
        sim?.dispose();
        const created = tsunamiModule.createSimulation(req.world, req.params, req.environment, req.options);
        sim = created as TsunamiSimulation;
        sim.metrics();
        const snapshot = sim.snapshot();
        post({ type: 'ready', id: req.id, dt: sim.dt, crestTimes: sim.schedule.crestTimes, snapshot }, snapshotTransferables(snapshot));
        break;
      }
      case 'advance': {
        if (!sim) throw new Error('Simulation not initialised');
        sim.advance(req.seconds);
        const snapshot = sim.snapshot();
        post({ type: 'snapshot', id: req.id, snapshot }, snapshotTransferables(snapshot));
        break;
      }
      case 'dispose': {
        sim?.dispose();
        sim = null;
        post({ type: 'disposed', id: req.id });
        break;
      }
    }
  } catch (err) {
    post({ type: 'error', id: req.id, message: err instanceof Error ? err.message : String(err) });
  }
};
