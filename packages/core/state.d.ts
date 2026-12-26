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

export type Impact={kind:'stun'|'log'|'push'|'down'|'launch';yaw:number};
export type Recoil={distance:number;travel:number;duration:number;left:number;yaw:number};
export interface Recovery {
  targetId: string; defeatId: number; x: number; y: number;
  yaw: number; air: number; elapsed: number;
}
export interface StrokePose {
  tool:number; duration:number; contact:number; saw:boolean; landed:boolean;
  cutTime?:number; ending:boolean; frozen?:number;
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
  defeat?: { id: number; elapsed: number; returning?: boolean; rescuer?: Recovery | null; wake?: number } | { wake: number; id?: never } | null;
  rescue?: Recovery | null;
  jumpVelocity?: number;
  onBed?: boolean;
  onRock?: boolean;
  trick?: {id:string} | null;
  flip?: number;
  carve?: number;
  impacts?: number;
  swingId?: number;
  previousPunch?: number;
  swingPoint?: {x:number;y:number;z:number} | null;
  toolTime?: number;
  toolIdle?: number;
  approach?: boolean;
  heldTree?: number;
  stopCut?: boolean;
  stroke?: StrokePose | null;
  reaction?: (Impact & {by:string;left:number}) | null;
  bearRecoil?: Recoil | null;
  playerGuard?: boolean;
  rideHome?: RideHomeInfo | null;
  mapOpen?: boolean;
  riderYaw?: number;
  skating?: boolean;
  skateSpeed?: number;
  skateYaw?: number;
  driving?: boolean;
  loaded?: boolean;
  running?: boolean;
  axe?: number;
  pet?: string;
  deliveryChase?: boolean;
  deliveryPace?: number;
  petPose?: PetPoseInfo | null;
  petWork?: PetWorkInfo | null;
  jeans?: number;
  swing?: number;
  swingTool?: number;
  swingDuration?: number;
  punchSide?: number;
  snapTime?: number;
  repelSkill?: number;
  repelTime?: number;
  repelYaw?: number;
  shakeTime?: number;
  clampReach?: number;
  springReach?: number;
  gasLeft?: number;
  dodge?: number;
  dodgeYaw?: number;
  carryingKind?: string | null;
  throwTime?: number;
  carryingRadius?: number;
  face?: unknown;
  strap?: number[] | null;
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

export type Flight={age:number;yaw:number;duration?:number;range?:number;height?:number};
export type Flinch={denimHit:string;denimTime:number;denimDuration:number;denimYaw:number};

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
  followUp?: Flinch | null;
  launchHeight?: number;
  flight?: Flight | null;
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
  followUp?: Flinch | null;
  launchHeight: number;
  flight: Flight | null;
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
