import type {Point} from '../core/math.ts';
import type {BearBody} from '../gameplay/bear-body.ts';
import {freshMemory,type TacticalBear} from '../gameplay/bear-tactics.ts';

export interface BearSeed extends Point {id:string;name:string;kind:string;variant?:number}
type Flight={age:number;yaw:number;duration?:number;range?:number;height?:number};
type Flinch={denimHit:string;denimTime:number;denimDuration:number;denimYaw:number};
interface Behaviour {
  visible:boolean;chasing:boolean;targetId:string|null;cargoChase:boolean;walking:boolean;
  patrolGoal:(Point & {transit?:boolean})|null;pause:number;legs:number;stun:number;windup:number;lost:number;
  cooldown:number;retreat:boolean;safeFlee:number;hit:number;howl:number;distract:number;
  launchHeight:number;flight:Flight|null;bracing:number;dogCalled:boolean;
  approaching:boolean;acquiring:boolean;acquireTime:number;bumps:number;ram:number;path:Point[];
  repath:number;sprint:number;rest:number;resist:number;attack:string;windupTotal:number;pouncing:boolean;
  rise:number;rage:boolean;raged:boolean;misses:number;heavies:number;rush:number;chargeWait:number;
  probe:number;plan:TacticalBear['plan'];tutorial:boolean;sample:number;around:TacticalBear['around'];
  closing:TacticalBear['closing'];noiseBurst:Point|null;lastTrack:Point|null;drag:TacticalBear['drag'];
  tripped:WeakSet<object>;cautious:boolean;answerTime:number;engineTime:number;followThrough:number;
  heartStage:number;heartTime:number;heartDamage:number;hitFlee:number;
  denimHit:string;denimTime:number;denimDuration:number;followUp:Flinch|null;gasFlee:number;gasSource:Point|null;
}

// A reset forgets this encounter while keeping the ranger's post, patrol
// route and learned tactics. Every ranger owns its path and contact history.
export function restingBear():Behaviour{
  return {
    visible:true,chasing:false,targetId:null,cargoChase:false,walking:false,patrolGoal:null,pause:0,legs:0,
    stun:0,windup:0,lost:0,cooldown:0,retreat:false,safeFlee:0,hit:0,howl:0,distract:0,
    launchHeight:0,flight:null,bracing:0,dogCalled:false,approaching:false,acquiring:false,acquireTime:0,bumps:0,ram:0,path:[],
    repath:0,sprint:0,rest:1.6,resist:0,attack:'',windupTotal:.75,pouncing:false,
    rise:0,rage:false,raged:false,misses:0,heavies:0,rush:0,chargeWait:0,probe:0,plan:null,
    tutorial:false,sample:0,around:null,closing:null,noiseBurst:null,lastTrack:null,drag:null,
    tripped:new WeakSet(),cautious:false,answerTime:0,engineTime:0,followThrough:0,
    heartStage:0,heartTime:0,heartDamage:0,hitFlee:0,
    denimHit:'',denimTime:0,denimDuration:0,followUp:null,gasFlee:0,gasSource:null
  };
}

export type Bear=BearSeed & BearBody & TacticalBear & Behaviour & {
  homeX:number;homeY:number;home:Point;post?:Point;sector:number;trail:Point[];
  stepX:number;stepY:number;stepYaw:number;gait:number;stride:number;
  denimYaw?:number;logHitBy?:string;
};
export function resident(seed:BearSeed,index:number):Bear{
  const {x,y}=seed;
  return {
    yaw:0,...seed,homeX:x,homeY:y,home:{x,y},sector:index*1.57,trail:[],
    stepX:x,stepY:y,stepYaw:0,gait:0,stride:0,howlDuration:0,
    tool:'',toolAction:'',toolProgress:0,memory:freshMemory(),...restingBear()
  };
}
