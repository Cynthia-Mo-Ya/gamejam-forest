import type {WheelBet} from '../core/state.js';
import {clamp, type Point} from '../core/math.ts';

export const inputVersion = 2;
export const batchSize = 3; // 20 packets/s at 60 simulation ticks/s
const buttons = ['jump','strike','holding','holdStrike','released','snap','board','trade','pet','wood',
  'dodge','returnHome','camera','reset','cable','cancel','map','mouseLook','orbiting','touch'] as const;
const axes = {forward:1,right:1,run:1,look:Math.PI,turn:Math.PI,pitch:Math.PI,woodHold:60,woodRelease:60};
type Button = typeof buttons[number];
type Axis = keyof typeof axes;
type Point3 = Point & {z:number};
type Hit = Partial<Point3> & {index:number;point?:Point3};
export type Input = Partial<Record<Button,boolean> & Record<Axis,number>> & {
  lock?:number; bearIndex?:number; attack?:number; aim?:Point; aimPoint?:Point3;
  hit?:Hit|null; bet?:WheelBet; woodId?:string;
};
type Control = Input & {woodLog?:{netId?:string}|null};
const axisNames = Object.keys(axes) as Axis[];
const record=(v:unknown):v is Record<string,unknown>=>!!v && typeof v==='object' && !Array.isArray(v);
const number=(v:unknown):v is number=>typeof v==='number' && Number.isFinite(v);
function point3(value:unknown):Point3|undefined {
  if(!record(value))return;
  const {x,y,z}=value;
  if(number(x)&&number(y)&&number(z)&&Math.max(Math.abs(x),Math.abs(y),Math.abs(z))<4096)return {x,y,z};
}
function index(n:unknown,limit:number):n is number {
  return number(n) && Number.isSafeInteger(n) && n>=0 && n<limit;
}

// Copy only game controls. Coordinates, time deltas, ownership, tool stats
// and costs are never client-authoritative.
export function readInput(value:unknown, treeCount:number, bearCount:number):Input|undefined {
  if(!record(value))return;
  const out:Input={};
  for(const key of buttons)if(value[key]===true)out[key]=true;
  for(const key of axisNames){
    const n=value[key];
    if(number(n))out[key]=clamp(n,key==='run'||key.startsWith('wood')?0:-axes[key],axes[key]);
  }
  if(value.run===true)out.run=1;
  if(index(value.attack,5))out.attack=value.attack;
  if(index(value.bearIndex,bearCount))out.bearIndex=value.bearIndex;
  if(value.lock===-1||index(value.lock,treeCount))out.lock=value.lock;
  if(value.bet==='red'||value.bet==='black'||value.bet==='green')out.bet=value.bet;
  if(typeof value.woodId==='string' && value.woodId.length<=48)out.woodId=value.woodId;
  if(record(value.aim) && number(value.aim.x) && number(value.aim.y))
    out.aim={x:clamp(value.aim.x,-1,1),y:clamp(value.aim.y,-1,1)};
  if(value.aimPoint)out.aimPoint=point3(value.aimPoint);
  if(value.hit===null)out.hit=null;
  else if(record(value.hit)&&index(value.hit.index,treeCount)){
    const local=point3(value.hit), point=point3(value.hit.point);
    out.hit=local&&point?{index:value.hit.index,...local,point}:{index:value.hit.index};
  }
  return out;
}

export function packInput(controls:Control):Input {
  const result=readInput(controls,Infinity,Infinity)!;
  if (controls.woodLog?.netId) result.woodId=controls.woodLog.netId;
  return result;
}

export interface InputBatch {type:'inputs'; first:number; frames:Input[]; face?:object}
export class InputBuffer {
  private queue:{seq:number; input:Input}[]=[];
  private highest=0;
  readonly treeCount:number;
  readonly bearCount:number;
  constructor(treeCount:number,bearCount:number) {
    this.treeCount=treeCount;
    this.bearCount=bearCount;
  }
  accept(packet:unknown) {
    if(!record(packet)||!index(packet.first,Number.MAX_SAFE_INTEGER-6)||packet.first<=this.highest)return false;
    const {frames,first}=packet;
    if(!Array.isArray(frames)||!frames.length||frames.length>6)return false;
    const batch=frames.map(f=>readInput(f,this.treeCount,this.bearCount));
    if(batch.some(f=>!f))return false;
    // Never spend more simulation time than the room clock grants. A slow
    // connection may skip old inputs but cannot accelerate movement.
    batch.forEach((input,i)=>this.queue.push({seq:first+i,input:input!}));
    this.highest=first+frames.length-1;
    if(this.queue.length>18)this.queue.splice(0,this.queue.length-18);
    return true;
  }
  get latest(){return this.highest}
  get length(){return this.queue.length}
  next(){return this.queue.shift()}
}
