import {rooms,riverX,waterDepth,onBridge,distances,smooth} from '../../packages/gameplay/travel.ts';
import type {GameState,Layout,Peer,PeerPose} from '../../packages/simulation/state.ts';
import type {Point} from '../../packages/core/math.ts';
import type {Group,Mixer} from './mixer.ts';
import {shakeDuration,firstBeat,beatInterval,beats} from '../../packages/gameplay/water-shake.ts';

const {min,max,abs,cos,sin,hypot,random}=Math;
type Listener=Point & {yaw:number;viewYaw?:number};
export const variation=(amount=.065)=>1+(random()*2-1)*amount;
export const panTo=(s:Listener,x:number,y:number,yaw=s.yaw)=>.8*((y-s.y)*cos(yaw)-(x-s.x)*sin(yaw))/max(1,hypot(x-s.x,y-s.y));
export function spatial(listener:Listener,source:Point,range:number){
  const d=hypot(source.x-listener.x,source.y-listener.y);
  if(!(d<range))return;
  return {gain:.72*(1-smooth((d-2)/(range-2))),pan:panTo(listener,source.x,source.y,listener.yaw+(listener.viewYaw||0))};
}

export type WindPass=[fraction:number,gain:number,rate:number,pan:number];
// Pop and landing rates shape the deck hit. Each wind pass starts at
// a point in the jump arc [fraction, gain, rate, pan].
export const trickSounds:Record<string,{pop:number;land:number;wind:WindPass[]}>={
  kick:    {pop:1.00,land:1.00,wind:[[.24,.14,1.36, .12]]},
  heel:    {pop:1.06,land:1.04,wind:[[.19,.12,1.54,-.22],[.47,.11,1.67,-.08]]},
  shove:   {pop: .94,land: .98,wind:[[.22,.12,1.02,-.48],[.49,.11,1.12, .48]]},
  tre:     {pop:1.03,land:1.02,wind:[[.18,.14,1.15, .35],[.42,.12,1.59,-.29]]},
  dolphin: {pop:1.09,land: .96,wind:[[.29,.16, .92, .04]]},
  casper:  {pop: .98,land:1.06,wind:[[.20,.11,1.65,-.15],[.55,.13,1.28, .19]]},
  backflip:{pop: .89,land: .92,wind:[[.25,.16, .68,   0]]}
};

interface Previous {pose:PeerPose;time:number;gait:number}

// Sample the visible positions for footsteps, splashes and moving loops.
// A suspended listener forgets previous poses and cannot replay old movement.
export function spatialSounds(layout:Layout,{play,loop}:Mixer){
  const {nodes,edges,width}=layout;
  if(!nodes||!edges||width===undefined)throw Error('音效定位需要地图道路数据');
  const buildings=rooms(layout),lane=distances({nodes,edges,width}),den=nodes.D,town=nodes.T;
  let peerMotion=new WeakMap<Peer,Previous>();
  const variants:Record<string,number>={};
  function pick(name:string,n=4){
    // Choose a different take, even at a constant pace.
    const i=((variants[name]??0)+1+Math.floor(random()*(n-1)))%n;
    variants[name]=i;
    return name+(i+1);
  }
  function floorAt(s:Point & {onRock?:boolean},depth:number,room:boolean,cave:boolean,dx:number){
    return depth?'wet':room||onBridge(s.x,s.y,layout)?'wood':
      s.onRock||cave||abs(dx)<8.9?'stone':s.x>town.x-12||lane(s.x,s.y)[0]<.1?'dirt':'grass';
  }

  // Trigger only the beat just crossed. Cutting the move short also
  // stops the sound without leaving any future splashes queued.
  function shakeSound(before=0,left=0,gain=1,pan?:number){
    if(!(left>0&&before>left))return;
    const i=Math.floor((shakeDuration-firstBeat-left)/beatInterval);
    if(i<0||i>=beats||i===Math.floor((shakeDuration-firstBeat-before)/beatInterval))return;
    play(pick('wet'),(.21-.023*i)*gain,1.42+.08*i,pan??(i%2?.4:-.4));
  }

  // Follow the same interpolated poses as the visible players. Leaving a
  // loop untouched lets the mixer's normal end-of-frame fade stop it.
  function nearbyPlayers(s:GameState){
    if(!s.remotePeers?.size)return;
    const now=performance.now();
    for(const peer of s.remotePeers.values()){
      const p=peer.current,at=spatial(s,p,24);
      if(!at||peer.lastSeen==null||now-peer.lastSeen>450||p.paused||p.rideHome||p.defeat||
          p.passenger||s.passenger===peer.id){
        peerMotion.delete(peer);
        continue;
      }
      const {gain,pan}=at;
      const last=peerMotion.get(peer);
      const old=last&&now-last.time<450?last.pose:null;
      const dist=old?hypot(p.x-old.x,p.y-old.y):0;
      const state={pose:p,time:now,gait:old&&last?last.gait:0};
      peerMotion.set(peer,state);
      const sustain=(clip:string,level:number,rate:number,bus:Group='vehicle')=>loop(clip,level*gain,rate,pan,bus,peer.id+':'+clip);
      const hit=(clip:string,level:number,rate=1)=>play(clip,level*gain,rate,pan);
      const grounded=!p.air||p.onBed||p.onRock;
      if(p.stroke?.saw&&!p.stroke.ending){
        const hand=p.stroke.tool===3;
        sustain(hand?'saw':'chainsaw',p.stroke.landed?.34:.21,hand?1:p.axe===7?1.16:.92,'sfx');
      }
      if(p.skating){
        const roll=min(1,abs(p.skateSpeed??0)/9);
        if(grounded&&roll>0)sustain('roll',roll*(waterDepth(layout,p.x,p.y)?.05:.14),.69+.62*roll);
      }else if(p.driving&&p.truck){
        const {ride,speed}=p.truck;
        const ratio=min(1,abs(speed)/([0,6,8,10,9,13,15][ride]||10));
        if(ride>=5)sustain(ride===6?'diesel':'engine',.045+.035*ratio,.91+1.21*ratio);
        else if(ride===3)sustain('electric',.067*ratio,.68+1.42*ratio);
        else sustain('chain',.059*ratio,.47+1.22*ratio);
        sustain('wheels',.039*min(1,abs(speed)/6),.52+.9*ratio);
      }
      // A snapshot, teleport or return from a suspended tab isn't an action.
      if(!old||dist>4)continue;
      shakeSound(old.shakeTime,p.shakeTime,gain,pan);
      if(p.skating!==old.skating)hit(p.skating?'skateLand2':'skatePop',.17);
      if(p.skating&&old.skating){
        if(p.trick&&!old.trick)hit('skatePop',.29,trickSounds[p.trick.id]?.pop);
        if(!p.trick&&old.trick&&grounded)hit(pick('skateLand',3),.41,trickSounds[old.trick.id]?.land);
      }
      if(!!p.carryingKind!==!!old.carryingKind)hit(p.carryingKind?'lift':'drop',.48,variation());
      if(!grounded||p.skating||p.driving||p.reaction||p.dodge||!dist)continue;
      state.gait+=dist*.67;
      if(state.gait>=1){
        state.gait%=1;
        const depth=waterDepth(layout,p.x,p.y),room=buildings.some(h=>h.contains(p.x,p.y));
        const cave=abs(p.x-den.x)<4.6&&abs(p.y-den.y)<4;
        hit(pick(floorAt(p,depth,room,cave,riverX(layout,p.y)-p.x)),.18,variation(.084));
      }
    }
  }
  return {buildings,den,pick,floorAt,shakeSound,nearbyPlayers,reset(){peerMotion=new WeakMap()}};
}
