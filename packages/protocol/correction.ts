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
  characterFace?: object|null;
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
  dropped?: number;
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

const record=(value:unknown):value is Record<string,unknown>=>
  !!value&&typeof value==='object'&&!Array.isArray(value);
const booleans=['driving','skating','onRock','onBed','thirdPerson'];
const vehicleFields=['ride','x','y','yaw','speed'];
const suspensionFields=['bend','tailgate','bounce'];
const shops=['L','I','Y','V'];
const fallFields=['id','elapsed','black','homeAt'];
const rescueFields=['defeatId','x','y','yaw','air','elapsed'];

// A truncated acknowledgement cannot advance the client's high water mark.
// Keep this check at the network boundary, before prediction mutates any pose.
export function isCorrection(packet:unknown):packet is Correction{
  if(!record(packet)||packet.type!=='correction'||!Number.isSafeInteger(packet.seq))return false;
  if(packet.dropped!==undefined&&(!Number.isSafeInteger(packet.dropped)||Number(packet.dropped)<0))return false;
  const {pose,truck,held,inventory,defeat,rescue,rideHome}=packet;
  if(!Array.isArray(pose)||pose.length!==poseFields.length||!pose.every(Number.isFinite))return false;
  if(!Number.isFinite(packet.hp)||held!==null&&typeof held!=='string')return false;
  for(const key of booleans)if(typeof packet[key]!=='boolean')return false;
  if(truck!==null){
    if(!record(truck))return false;
    for(const key of vehicleFields)if(!Number.isFinite(truck[key]))return false;
    for(const key of suspensionFields)if(truck[key]!==undefined&&!Number.isFinite(truck[key]))return false;
  }
  if(inventory!==undefined){
    if(!record(inventory)||!Number.isFinite(inventory.axe)||!Number.isFinite(inventory.jeans)||
       !Number.isFinite(inventory.coins)||typeof inventory.pet!=='string'||!record(inventory.owned))return false;
    for(const shop of shops)if(!Array.isArray(inventory.owned[shop]))return false;
  }
  if(defeat!==undefined){
    if(!record(defeat)||typeof defeat.multiplayer!=='boolean')return false;
    for(const key of fallFields)if(!Number.isFinite(defeat[key]))return false;
  }
  if(rescue!==undefined){
    if(!record(rescue)||typeof rescue.targetId!=='string')return false;
    for(const key of rescueFields)if(!Number.isFinite(rescue[key]))return false;
  }
  if(rideHome!==undefined&&(!record(rideHome)||!Number.isFinite(rideHome.elapsed)||!Number.isFinite(rideHome.progress)))return false;
  return true;
}
