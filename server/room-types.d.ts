import type {PoseMessage,PoseTuple,PoseState,WorldLog,RouletteTable} from '../packages/protocol/types.js';
export type * from '../packages/protocol/types.js';

// --- Server room & broadcast protocol ---

export interface RoomSocket {
  writableNeedDrain?: boolean;
  once: (event: string, listener: () => void) => unknown;
}

export interface Controller {
  receive(packet: object): void;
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
  swapCargo(a: RoomClient, b: RoomClient): Record<string, unknown[]>;
}

export interface BroadcastRoom {
  code: string;
  hostId: string;
  dayOrigin: number;
  coins: number;
  bestOrder: number;
  colorCursor: number;
  players: Map<string, RoomClient>;
  poseTimer?: NodeJS.Timeout | null;
  world: RoomWorld;
}

export interface RoomWheelPhysics {
  getLogBody: (log: WorldLog) => {
    velocity: { set: (x: number, y: number, z: number) => unknown };
    angularVelocity: { set: (x: number, y: number, z: number) => unknown };
  };
  isSettledStake: (log: WorldLog) => boolean;
  lockStake: (log: WorldLog) => void;
  resolveStake: (log: WorldLog, won: boolean) => void;
}

export interface RoomWheelSim {
  state: { roulette: RouletteTable };
  physics: RoomWheelPhysics;
  layout: { nodes?: { Z?: { x: number; y: number } } };
}
