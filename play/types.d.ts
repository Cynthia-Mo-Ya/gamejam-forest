// Pure TypeScript declarations shared by checkJs modules. Zero runtime code.

// --- Engine & renderer preferences ---

export type RendererMode = 'webgpu' | 'webgl' | 'webgl2';
export type PhysicsMode = 'rapier' | 'cannon';

export interface EnginePreferences {
  renderer: 'webgpu' | 'webgl' | 'webgl2';
  physics: PhysicsMode;
}

// --- Shader compiler helpers ---

export interface ProgramLike {
  usedTimes?: number;
  isReady?: () => boolean | null;
  getUniforms?: () => unknown;
}

export interface GLContextLike {
  flush?: () => void;
  isContextLost: () => boolean;
}

export interface CompilerRenderer {
  isWebGLRenderer?: boolean;
  info?: { programs?: ProgramLike[] };
  compile?: (objects: unknown, camera: unknown, scene?: unknown) => void;
  compileAsync?: (objects: unknown, camera: unknown, scene?: unknown) => Promise<unknown>;
  getRenderTarget: () => unknown;
  setRenderTarget: (target: unknown) => void;
  getContext?: () => GLContextLike;
}

// --- Shared pose & entity shapes ---

export type QuatTuple = [number, number, number, number];

export interface TruckInfo {
  ride: number;
  x: number;
  y: number;
  yaw: number;
  speed: number;
  tailgate: number;
  bend: number;
  lean: number;
}

export interface PetPoseInfo {
  x: number;
  y: number;
  yaw: number;
  speed: number;
}

export interface PetWorkInfo {
  id: string | number;
  index: number;
  elapsed: number;
}

export interface RideHomeInfo {
  elapsed: number;
  progress: number;
}

export interface PoseState {
  x?: number;
  y?: number;
  yaw?: number;
  pitch?: number;
  air?: number;
  vertical?: number;
  speed?: number;
  hp?: number;
  paused?: boolean;
  defeat?: { id: number; elapsed: number; returning?: boolean } | { wake: number } | null;
  rescue?: {
    targetId: string; defeatId: number; x: number; y: number;
    yaw: number; air: number; elapsed: number;
  } | null;
  jumpVelocity?: number;
  onBed?: boolean;
  onRock?: boolean;
  trick?: unknown;
  flip?: number;
  carve?: number;
  impacts?: unknown;
  swingId?: number;
  previousPunch?: number;
  swingPoint?: unknown;
  toolTime?: number;
  toolIdle?: number;
  approach?: unknown;
  heldTree?: unknown;
  stopCut?: unknown;
  stroke?: unknown;
  reaction?: unknown;
  bearRecoil?: unknown;
  playerGuard?: unknown;
  rideHome?: RideHomeInfo | null;
  mapOpen?: boolean;
  riderYaw?: number;
  skating?: boolean;
  skateSpeed?: number;
  skateYaw?: number;
  driving?: boolean;
  loaded?: boolean;
  running?: boolean;
  axe?: unknown;
  pet?: unknown;
  deliveryChase?: unknown;
  deliveryPace?: unknown;
  petPose?: PetPoseInfo | null;
  petWork?: PetWorkInfo | null;
  jeans?: unknown;
  swing?: unknown;
  swingTool?: unknown;
  swingDuration?: number;
  punchSide?: unknown;
  snapTime?: number;
  repelSkill?: unknown;
  repelTime?: number;
  repelYaw?: number;
  shakeTime?: number;
  clampReach?: number;
  springReach?: number;
  gasLeft?: number;
  dodge?: unknown;
  dodgeYaw?: number;
  carryingKind?: string | null;
  throwTime?: number;
  carryingRadius?: number;
  face?: unknown;
  strap?: unknown;
  truck?: TruckInfo | null;
  skateboard?: unknown;
  passenger?: string | null;
  [key: string]: unknown;
}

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

export interface WorldLogInput {
  netId: string;
  kind: string;
  basePrice: number;
  multiplier?: number;
  radius: number;
  x: number;
  y: number;
  height: number;
  rotation?: number[] | null;
  falling?: boolean;
  inFlight?: boolean;
  carrierId?: string | null;
}

export interface WorldLog {
  netId: string;
  kind: string;
  basePrice: number;
  multiplier: number;
  radius: number;
  x: number;
  y: number;
  height: number;
  rotation: number[];
  falling: boolean;
  inFlight: boolean;
  carrierId: string | null;
  [key: string]: unknown;
}

export type WorldLogTuple = [
  netId: string,
  kind: string,
  basePrice: number,
  multiplier: number,
  radius: number,
  x: number,
  y: number,
  height: number,
  rotation: number[],
  falling: boolean,
  inFlight: boolean,
  carrierId: string | null,
];

export interface WorldBearInput {
  x?: number;
  y?: number;
  yaw?: number;
  visible?: boolean;
  chasing?: boolean;
  targetId?: string | null;
  cargoChase?: boolean;
  walking?: boolean;
  legs?: number;
  gait?: number;
  stride?: number;
  windup?: number;
  windupTotal?: number;
  rise?: number;
  rush?: number;
  followThrough?: number;
  ram?: number;
  attack?: string;
  rage?: boolean;
  stun?: number;
  hit?: number;
  howl?: number;
  howlDuration?: number;
  denimHit?: string;
  logHitBy?: string;
  denimTime?: number;
  denimDuration?: number;
  denimYaw?: number;
  followUp?: unknown;
  launchHeight?: number;
  flight?: unknown;
  gasFlee?: number;
  resist?: number;
  hitFlee?: number;
  retreat?: boolean;
  safeFlee?: number;
  heartDamage?: number;
  heartStage?: number;
  heartTime?: number;
  sprint?: number;
  tool?: string;
  toolAction?: string;
  toolProgress?: number;
}

export interface WorldBear {
  x: number;
  y: number;
  yaw: number;
  visible: boolean;
  chasing: boolean;
  targetId?: string | null;
  cargoChase: boolean;
  walking: boolean;
  legs: number;
  gait: number;
  stride: number;
  windup: number;
  windupTotal: number;
  rise: number;
  rush: number;
  followThrough: number;
  ram: number;
  attack: string;
  rage: boolean;
  stun: number;
  hit: number;
  howl: number;
  howlDuration: number;
  denimHit: string;
  logHitBy?: string;
  denimTime: number;
  denimDuration: number;
  denimYaw: number;
  followUp?: unknown;
  launchHeight: number;
  flight: unknown;
  gasFlee: number;
  resist: number;
  hitFlee: number;
  retreat: boolean;
  safeFlee: number;
  heartDamage: number;
  heartStage: number;
  heartTime: number;
  sprint: number;
  tool: string;
  toolAction: string;
  toolProgress: number;
  [key: string]: unknown;
}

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

// --- Server room & broadcast protocol ---

export interface RoomSocket {
  writableNeedDrain?: boolean;
  once: (event: string, listener: () => void) => unknown;
}

export interface RoomClient {
  id: string;
  room: BroadcastRoom;
  socket: RoomSocket;
  lastState: PoseState | null;
  lastUpdate?: number;
  poseDelta?: boolean;
  poseBatch?: boolean;
  compactPose?: boolean;
  compactWorld?: boolean;
  poseQueue?: PoseTuple[] | null;
  pendingMoves?: Map<string | number, PoseMessage> | null;
  truckSlot?: string;
  truckRevision: number;
  truckPending: number;
  rider?: RoomClient | null;
  driver?: RoomClient | null;
  send: (payload: unknown, cached?: unknown) => unknown;
}

export interface BroadcastRoom {
  players: Map<string, RoomClient>;
  poseTimer: unknown;
  world: {
    swapCargo: (a: RoomClient, b: RoomClient) => Record<string, unknown[]>;
  };
}

export interface TruckRequestMessage {
  slot: string;
  ride: number;
}

// --- Roulette / wheel protocol ---

// Local logs need no network ID. Only the room requires fully identified logs.
export interface RouletteLog {
  x: number;
  y: number;
  basePrice: number;
  multiplier?: number;
  netId?: string;
}

export interface RouletteRound {
  index: number;
  offset: number;
  bet: string;
  elapsed: number;
  rolling: boolean;
  logs: RouletteLog[];
}

export interface RoomRouletteRound extends RouletteRound {
  logs: WorldLog[];
  id: number;
  by: string;
  ids: string[];
  confirmed?: number;
}

export interface RouletteTable<R extends RouletteRound = RouletteRound> {
  logs: R['logs'];
  mine: R['logs'] | null;
  near: boolean;
  unavailable: boolean;
  by: string | null;
  bet: string | null;
  round: R | null;
  settling: boolean;
}

export interface RouletteState {
  stakes: Array<[string, string]>;
  waiting: string[];
  by: string | null;
  bet: string | null;
  round: Omit<RoomRouletteRound, 'logs' | 'confirmed'> | null;
}

export interface RouletteClock {
  clock: number;
  elapsed: number;
}

export interface WheelRequestMessage {
  type: string;
  bet: string;
  logIds?: string[];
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
  state: { roulette: RouletteTable<RoomRouletteRound> };
  physics: RoomWheelPhysics;
  layout: { nodes?: { Z?: { x: number; y: number } } };
}
