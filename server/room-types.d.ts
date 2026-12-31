import type {RoomEvent} from '../packages/protocol/events.js';
import type {PoseMessage,PoseTuple,PoseState,RouletteTable,WorldLog} from '../packages/protocol/types.js';
import type {Log} from '../packages/physics/timber-types.ts';
export type * from '../packages/protocol/types.js';

// --- Server room & broadcast protocol ---

export interface RoomSocket {
  writableNeedDrain?: boolean;
  once: (event: string, listener: () => void) => unknown;
}

export interface Controller {
  receive(packet: RoomEvent): void;
  recover(resume:boolean):import('../packages/protocol/events.js').Recovery|undefined;
  accept(packet: unknown): void;
  edit(action: string, value: unknown): void;
  advance(now: number): void;
  commit(): void;
  dispose(): void;
}

export interface Connection {
  id: string;
  socket: RoomSocket;
  room: BroadcastRoom | null;
  controller?: Controller | null;
  send(payload: unknown, cached?: unknown): unknown;
}

export interface RoomClient extends Connection {
  room: BroadcastRoom;
  name: string;
  color: number;
  eagerPose: boolean;
  logBatch: boolean;
  roomWheel: boolean;
  face: unknown;
  sampleAt: number;
  lastImpact: number;
  rescuer: string | null;
  rescuing: PoseState['rescue'];
  lastState: PoseState | null;
  lastUpdate?: number;
  fellAt?: number;
  snapReady?: number;
  poseDelta?: boolean;
  poseBatch?: boolean;
  fastPose?: boolean;
  motionBase?: number;
  movement?: PoseState;
  compactPose?: boolean;
  compactWorld?: boolean;
  poseQueue?: PoseTuple[] | null;
  pendingMoves?: Map<string | number, PoseMessage> | null;
  boardSlot: number;
  truckSlot?: string;
  truckRevision: number;
  truckPending: number;
  rider?: RoomClient | null;
  driver?: RoomClient | null;
}

export interface RoomWorld {
  advance(now: number): void;
  handle(client: RoomClient, message: object): boolean;
  sell(client: RoomClient, ids: string[]): {delta: number; baseValue: number; trips?: number};
  setHealth(index: number, value: number): void;
  snapshot(client: RoomClient): void;
  leave(client: RoomClient): void;
  dispose(): void;
  swapCargo(a: RoomClient, b: RoomClient): Record<string, WorldLog[]>;
}

export interface BroadcastRoom {
  code: string;
  instance: string;
  hostId: string;
  dayOrigin: number;
  coins: number;
  bestOrder: number;
  colorCursor: number;
  players: Map<string, RoomClient>;
  poseTimer?: NodeJS.Timeout | null;
  world: RoomWorld;
}

// Only live timber has a solver axis and an owner. Pack its public pose
// explicitly when it crosses the wire.
export interface RoomLog extends Log {
  netId:string;
  ownerId?:string|null;
  load?:string|null;
}
export interface RoomWheelPhysics {
  getLogBody: (log: RoomLog) => {
    velocity: { set: (x: number, y: number, z: number) => unknown };
    angularVelocity: { set: (x: number, y: number, z: number) => unknown };
  } | null;
  isSettledStake: (log: RoomLog) => boolean;
  lockStake: (log: RoomLog) => void;
  resolveStake: (log: RoomLog, won: boolean) => void;
}

export interface RoomWheelSim {
  state: { roulette: RouletteTable };
  physics: RoomWheelPhysics;
  layout: { nodes?: { Z?: { x: number; y: number } } };
}
