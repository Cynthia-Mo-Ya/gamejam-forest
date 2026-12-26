import type {PoseState,WorldLog,WorldLogTuple,WorldBear} from '../core/state.js';
export type * from '../core/state.js';

// --- Pose wire protocol ---

export type PoseMessageType =
  | 'state'
  | 'state_delta'
  | 'player_state'
  | 'player_state_delta';

export interface PoseMessage {
  type: PoseMessageType;
  id?: string | number;
  at: number;
  state: PoseState;
}

export type PoseTuple = [0 | 1, number, string | number, ...unknown[]];

// --- World sync & wire protocol ---

export type WorldMessageType = 'world_tick' | 'world_delta';

export interface WorldMessage {
  type: WorldMessageType;
  logs: WorldLog[];
  bears: WorldBear[];
  [key: string]: unknown;
}

export interface WorldWireMessage {
  type: WorldMessageType;
  wire: number;
  logs: Array<WorldLog | WorldLogTuple>;
  bears: Array<Partial<WorldBear>>;
  [key: string]: unknown;
}

export type OwnerPoseTuple = [
  x: number,
  y: number,
  height: number,
  rotation: number[],
  load: unknown,
  loose: unknown,
];

export interface OwnerLogPose {
  logId: string;
  pose: OwnerPoseTuple;
}

export interface OwnerPoseInput {
  netId: string;
  x: number;
  y: number;
  height: number;
  rotation: number[];
  load: unknown;
  loose: unknown;
}

export interface LogBatchRow {
  logId: string;
  x: number;
  y: number;
  height: number;
  rotation: number[];
  load: unknown;
  loose: unknown;
}

export interface LogBatchMessage {
  type: 'log_batch';
  logs: LogBatchRow[];
}

export interface ThrowSpec {
  yaw: number;
  pitch: number;
  charge: number;
}

export interface ThrowMessage {
  x: number;
  y: number;
  height: number;
  throwSpec: ThrowSpec;
}

export interface TruckRequestMessage {
  slot: string;
  ride: number;
}

export interface WheelRequestMessage {
  type: string;
  bet: string;
  logIds?: string[];
}
