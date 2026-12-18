import type { EnvironmentConfig } from '../engine/environment/types';
import type { SimWorld } from '../engine/environment/rasterize';
import type { SimSnapshot, SimulationOptions } from '../disasters/types';
import type { TsunamiParams } from '../disasters/tsunami/params';

export type WorkerRequest =
  | { type: 'init'; id: number; world: SimWorld; params: TsunamiParams; environment: EnvironmentConfig; options: SimulationOptions }
  | { type: 'advance'; id: number; seconds: number }
  | { type: 'dispose'; id: number };

export type WorkerResponse =
  | { type: 'ready'; id: number; dt: number; crestTimes: number[]; snapshot: SimSnapshot }
  | { type: 'snapshot'; id: number; snapshot: SimSnapshot }
  | { type: 'disposed'; id: number }
  | { type: 'error'; id: number; message: string };

export function snapshotTransferables(s: SimSnapshot): ArrayBuffer[] {
  const list: ArrayBuffer[] = [s.field.buffer as ArrayBuffer, s.buildingDamage.buffer as ArrayBuffer, s.treeState.buffer as ArrayBuffer, s.vehicleState.buffer as ArrayBuffer, s.floating.buffer as ArrayBuffer];
  if (s.maxDepth) list.push(s.maxDepth.buffer as ArrayBuffer);
  return list;
}
