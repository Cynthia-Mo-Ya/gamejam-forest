// A sound may be produced by a local tick, a worker tick or a rendered
// gesture. Only values cross the thread boundary, never a sample or object
// owned by the audio device.
export interface Chop {tool:number;last:boolean;kind:string}
export type BearCall='alert'|'windup'|'bearHit'|'scrape'|'dragTimber'|'rollStone';
interface BearSound {
  kind:string;id:string;distance:number;pan:number;
  progress?:number;driving?:boolean;melee?:string;
}
type Trigger =
  | 'enter'|'paperDraw'|'paperFold'|'paperStow'|'shopOpen'|'shopClose'
  | 'swipe'|'pickup'|'load'|'drop'|'jolt'|'ram'|'stretch'|'dog'
  | 'trunkSnap'|'trunkLand'|'millBell'|'cable'|'bedLanding'|'home'|'caught'
  | 'sale'|'prize'|'buy'|'equip'|'deny'|'compress'|'revive';
type WithLevel='paperTurn'|'snap'|'repel'|'wheel'|'board'|'leave'|'toolWindup'|'impact';

export type SoundEvent =
  | [name:Trigger]
  | [name:WithLevel,level:number]
  | [name:'hurt',damage?:number]
  | [name:'land'|'pop',trick:string]
  | [name:'chop',hit:Chop]
  | [name:BearCall,bear:BearSound];
export type Cue=(...event:SoundEvent)=>void;
