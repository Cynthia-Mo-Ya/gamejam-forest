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
  defeat?: { id: number; elapsed: number; returning?: boolean } | { wake: number; id?: never } | null;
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
  skateboard?: {x:number; y:number; yaw:number; starter?:string} | null;
  passenger?: string | null;
  [key: string]: unknown;
}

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

// --- Roulette / wheel protocol ---

// Local logs need no network ID. Only the room requires fully identified logs.
export interface RouletteLog {
  x: number;
  y: number;
  basePrice: number;
  multiplier?: number;
  netId?: string;
}

export type WheelBet = 'red' | 'black' | 'green';
export interface RouletteRound {
  index: number;
  offset: number;
  bet: WheelBet;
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
  bet: WheelBet | null;
  round: R | null;
  settling: boolean;
}

export interface RouletteState {
  stakes: Array<[string, string]>;
  waiting: string[];
  by: string | null;
  bet: WheelBet | null;
  round: Omit<RoomRouletteRound, 'logs' | 'confirmed'> | null;
}

export interface RouletteClock {
  clock: number;
  elapsed: number;
}
