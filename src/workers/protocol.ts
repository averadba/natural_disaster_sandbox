import type { EnvironmentConfig } from '../engine/environment/types';
import type { SimWorld } from '../engine/environment/rasterize';
import type { ActiveDisasterId } from '../disasters/modules';
import type { ParamValues, SimSnapshot, SimulationOptions, TimelineMarker } from '../disasters/types';

export type WorkerRequest =
  | { type: 'init'; id: number; disaster: ActiveDisasterId; world: SimWorld; params: ParamValues; environment: EnvironmentConfig; options: SimulationOptions }
  | { type: 'advance'; id: number; seconds: number }
  | { type: 'dispose'; id: number };

export type WorkerResponse =
  | { type: 'ready'; id: number; dt: number; markers: TimelineMarker[]; snapshot: SimSnapshot }
  | { type: 'snapshot'; id: number; snapshot: SimSnapshot }
  | { type: 'disposed'; id: number }
  | { type: 'error'; id: number; message: string };

export function snapshotTransferables(s: SimSnapshot): ArrayBuffer[] {
  const list: ArrayBuffer[] = [s.field.buffer as ArrayBuffer, s.buildingDamage.buffer as ArrayBuffer, s.treeState.buffer as ArrayBuffer, s.vehicleState.buffer as ArrayBuffer, s.floating.buffer as ArrayBuffer];
  if (s.volcano) {
    const v = s.volcano;
    list.push(v.lava.buffer as ArrayBuffer, v.bombs.buffer as ArrayBuffer, v.burning.buffer as ArrayBuffer);
    if (v.pyroclastic) list.push(v.pyroclastic.buffer as ArrayBuffer);
    if (v.ash) list.push(v.ash.buffer as ArrayBuffer);
  }
  if (s.maxDepth) list.push(s.maxDepth.buffer as ArrayBuffer);
  return list;
}
