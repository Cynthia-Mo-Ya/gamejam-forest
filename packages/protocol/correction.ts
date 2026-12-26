import type {PoseState, RideHomeInfo} from '../core/state.js';

export const poseFields = ['x','y','yaw','pitch','viewYaw','air','vertical','skateSpeed','skateYaw'] as const;
export type Pose = Record<typeof poseFields[number], number>;
export type Truck = {
  ride: number; x: number; y: number; yaw: number; speed: number;
  bend?: number; tailgate?: number; bounce?: number;
};
export interface Fall {
  id: number;
  elapsed: number;
  black: number;
  multiplayer: boolean;
  homeAt: number;
  returning?: boolean;
  bed?: object;
  wake?: number;
  thirdPerson?: boolean;
}
interface Inventory {
  axe: number;
  jeans: number;
  pet: string;
  owned: object;
  coins: number;
}

export interface PilotState extends Pose, Inventory {
  carrying?: {netId?: string} | null;
  characterFace?: object;
  hp: number;
  truck: Truck | null;
  skating: boolean;
  driving: boolean;
  onRock: boolean;
  onBed: boolean;
  thirdPerson: boolean;
  seatPending?: boolean | number;
  defeat?: (Fall & {started: number; rescuer?: unknown}) | null;
  rescue?: PoseState['rescue'];
  rideHome?: RideHomeInfo | null;
}

export interface Correction {
  type: 'correction';
  seq: number;
  pose: number[];
  held: string | null;
  hp: number;
  truck: Truck | null;
  driving: boolean;
  skating: boolean;
  onRock: boolean;
  onBed: boolean;
  thirdPerson: boolean;
  waiting?: true;
  defeat?: Fall;
  rescue?: NonNullable<PoseState['rescue']>;
  rideHome?: RideHomeInfo;
  inventory?: Inventory;
}

function chassis(t: Truck | null): Truck | null {
  if (!t) return null;
  const {x, y, yaw, ride, speed, bend, tailgate, bounce} = t;
  return {x, y, yaw, ride, speed, bend, tailgate, bounce};
}

export function sample(s: PilotState): Omit<Correction,'type' | 'seq' | 'inventory'> {
  const d = s.defeat;
  return {
    held: s.carrying?.netId ?? null,
    pose: poseFields.map(key => s[key]),
    truck: chassis(s.truck),
    hp: s.hp,
    driving: s.driving,
    skating: s.skating,
    onRock: s.onRock,
    onBed: s.onBed,
    thirdPerson: s.thirdPerson,
    waiting: s.seatPending ? true : undefined,
    // Local timer origins and live references to the helper never travel.
    defeat: d ? {
      id:d.id, elapsed:d.elapsed, black:d.black, multiplayer:d.multiplayer,
      homeAt:d.homeAt, returning:d.returning, bed:d.bed, wake:d.wake, thirdPerson:d.thirdPerson
    } : undefined,
    rescue: s.rescue ? {...s.rescue} : undefined,
    rideHome: s.rideHome ? {...s.rideHome} : undefined
  };
}

export function correction(s: PilotState, seq: number, inventory: boolean): Correction {
  const ack: Correction = {type:'correction', seq, ...sample(s)};
  if (inventory) ack.inventory = {
    axe: s.axe, jeans: s.jeans, pet: s.pet, owned: structuredClone(s.owned), coins: s.coins
  };
  return ack;
}
