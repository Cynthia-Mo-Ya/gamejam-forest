import type {Chop,SoundEvent} from '../../packages/core/sound-events.ts';
import type {Controls} from '../../packages/core/controls.ts';
import type {GameState,Layout,Peer} from '../../packages/simulation/state.ts';
import type {Bear} from '../../packages/simulation/bear-state.ts';
import type {Tree} from '../../packages/physics/timber-types.ts';
import {spatialSounds,panTo,variation,spatial,trickSounds,type WindPass} from './spatial.ts';
import {bearThump,damageThud,rescueBoing} from './impacts.ts';
import {createMixer} from './mixer.ts';
import {createCoverAudio} from './cover-audio.ts';
import {riverX,waterDepth,onBridge,smooth} from '../../packages/gameplay/travel.ts';

type Effect=(sample:string,level:number,rate:number,pan:number,delay?:number)=>void;
const {min,max,cos,abs,hypot,random}=Math;
const musicGain=.10;

export function createAudio(layout:Layout,mix=createMixer()){
  const sounds=spatialSounds(layout,mix);
  const {pick,buildings,den,nearbyPlayers,floorAt,shakeSound}=sounds;
  const {play,loop}=mix;
  function ui(name:string,level:number,pitch=1,delay=0){play(name,level,pitch,0,delay,'ui')}
  // The guide pauses the world, not the context. Keep the UI bus available to
  // its tabs while page visibility, mute and WebGL loss still affect all buses.
  let paused=false,lastHover=-Infinity;
  function manual(open:boolean,reset=false){
    paused=open;
    if(open){mix.clear(true);sounds.reset()}
    if(reset)return; // The home transition has its own confirmation.
    ui('tick',.16,open?.72:1.12);
    ui('note',.13,open?1.5:.75,.055);
  }
  function page(index:number){
    const pitches=[.78,.88,.98,1.17,1.31];
    play('tick',.16,pitches[index%pitches.length],0,0,'ui','menu:tab');
  }
  function hover(){
    const now=performance.now();
    if(now-lastHover<85)return;
    lastHover=now;
    play('tick',.045,1.54,0,0,'ui','menu:hover');
  }
  function enable(flag:boolean){
    if(!flag)ui('tick',.18,.7); // Fades out immediately with the master.
    mix.setEnabled(flag);
    if(flag)ui('tick',.16,1.25);
  }
  let elapsed=0,lastCrash=-1,lastDeny=-1;
  let gait=.96,side=1,wasWet=false,lastShake=0,lastSpeed=0,braking=false;
  let lastBrake=-10,cargoTravel=0,gear=1,driveTime=0,reverseAt=0,menu=false,duckTime=0;
  let wind:WindPass[]|null=null,pass=0,mapPaused=false;
  const bearSteps=new Map<Bear,number>(),snaps=new WeakMap<Peer,number>();

  function windup(tool:number,emit:Effect=play){
    emit('swipe',tool===2?.34:.185,variation(),.18);
    const accent=tool===1?'snip':tool===5?'servo':null;
    if(accent)emit(accent,tool===1?.21:.36,variation(.035),.17,tool===1?.051:0);
  }
  function chop({tool,last,kind}:Chop,emit:Effect){
    if(tool<2)windup(tool,emit);
    const pitch=kind==='birch'?1.12:kind==='pine'?.96:.85;
    if(tool===6){emit(pick('wood'),.96,.68*variation(),.08);emit('servo',.25,1.18,.16,.055)}
    else if(tool===0)emit(pick('wood'),.82,pitch*.83*variation(),.04,.105);
    else emit(pick('chop'),.77,pitch*variation(),.04,tool===1?.105:0);
    if(last){
      emit('fell',.51,1,-.19,.33);
      emit('rustle',.164,.86,.31,.792);
    }
  }

  // A confirmed hit is an event. Sampling a swing on every frame would
  // repeat blows, play misses and lose the pet's separate contacts.
  function peerTreeHit(s:GameState,tree:Tree,peer:Peer,pet=false){
    if(paused||s.mapPaused||!peer)return;
    const at=spatial(s,tree,30);
    if(!at)return;
    const {gain,pan}=at,p=peer.target;
    if(!pet&&(p.snapTime??0)>0&&tree.cut){
      // A single snap can produce many tree_state messages.
      if(snaps.get(peer)===(p.swingId??0))return;
      snaps.set(peer,p.swingId??0);
      play('snap',.85*gain,1,pan);
      play('fell',.56*gain,.96,pan,.1);
      play('rustle',.22*gain,.86,pan,.45);
      return;
    }
    chop({tool:pet?0:p.axe??0,last:tree.cut,kind:tree.kind},
      (clip,level,rate,_offset,delay=0)=>play(clip,level*gain,rate,pan,delay));
  }
  function cue(...[name,value]:SoundEvent){
    if(paused)return;
    switch(name){
      case 'enter': ui('note',.19,.75);ui('note',.15,1.125,.085);break;
      case 'paperDraw': play('paperDraw',.21,variation(.03),.22,0,'ui','paper:hand');break;
      case 'paperTurn': {
        const side=value<0?-1:1;
        play('paperTurn',.19,1+side*.067,.32*side,0,'ui','paper:'+side);
        break;
      }
      case 'paperFold': play('paperFold',.21,variation(.03),0,0,'ui','paper:fold');break;
      case 'paperStow': play('paperDraw',.16,.91,.22,0,'ui','paper:hand');break;
      case 'snap':
        play('snap',.94,variation(.018),.14);
        if(value>0){
          play('fell',.55,.96,-.17,.096);
          if(value>1)play('fell',.32,1.09,.35,.23);
          play('rustle',.24,.86,.22,.45);
        }
        break;
      case 'toolWindup': windup(value);break;
      case 'chop': chop(value,play);break;
      case 'swipe': play('swipe',.23,variation(),.2);break;
      case 'pickup': play('lift',.51,variation(),.12);break;
      case 'pop': {
        const trick=trickSounds[value]??trickSounds.kick;
        wind=trick.wind;pass=0;
        play('skatePop',.29,trick.pop);
        break;
      }
      case 'land': {
        wind=null;
        const {land}=trickSounds[value]??trickSounds.kick;
        play(pick('skateLand',3),.41,land);
        break;
      }
      case 'load': play('load',.63,variation(),.08);play('rattle',.15,1,0,.06);break;
      case 'drop': play('drop',.62,variation(),-.26,.08);break;
      case 'board':
        driveTime=0;gear=1;lastSpeed=0;cargoTravel=0;reverseAt=0;
        if(value===1)play('skateLand2',.17,1.04);
        else if(value>=5){
          play('door',.40,value===6?.87:1,-.24);
          play('starter',.31,value===6?.88:1,0,.134);
        }else{play('rattle',.25,1.25);if(value===3)ui('note',.16,1.65,.07)}
        break;
      case 'leave':
        if(value===1)play('skatePop',.13,.87);
        else if(value>=5){play('stopMotor',.33);play('door',.4,1.05,-.24,.218)}
        else play('rattle',.21,1.14);
        break;
      case 'ram':
        play('crash',.38,.82);play('rattle',.24,1.04,0,.07);lastCrash=elapsed;
        break;
      case 'impact':
        if(elapsed-lastCrash>.37&&value>1.15){
          play(value>4?'crash':'rattle',min(.64,.13+value*.052),variation());
          lastCrash=elapsed;
        }
        break;
      case 'jolt': play('rattle',.32,variation());break;
      case 'hurt': {
        const damage=value??30;
        if(damage>0){
          const force=min(1,damage/60);
          duckTime=max(duckTime,.22);
          play(damageThud,.54+.1*force,(1.1-.22*force)*variation(.035),0,0,'sfx','player:hurt');
        }
        break;
      }
      case 'compress':
        play(rescueBoing,.68);break;
      case 'revive':
        for(const [i,p] of [1,1.25,1.5].entries())ui('note',.2,p,.09*i);
        break;
      case 'scrape': {
        // Two separate claw strokes share the bear's stereo position.
        // A counter between strokes cancels the second at the source.
        const {driving,distance,pan}=value,gain=1/(1+.055*max(0,distance-4));
        if(driving){
          play('rattle',.29*gain,variation(.065)*1.14,pan);
          play(pick('wood'),.32*gain,.73,pan,.035);
        }else{
          play(pick('dirt'),.39*gain,variation(.055)*.82,pan);
          play('rustle',.17*gain,variation(.06)*.83,pan,.027);
        }
        break;
      }
      case 'dragTimber':
      case 'rollStone': {
        const {distance,pan,progress=0}=value;
        const rolling=name==='rollStone',stop=progress>=1;
        const gain=(.88+.12*cos(progress*8*Math.PI))/(1+.038*max(0,distance-6));
        if(rolling){
          play(pick('stone'),gain*(stop?.52:.32),variation(.19)*.61,pan);
          play(pick('dirt'),gain*.19,variation(.12)*.68,pan,.073);
        }else{
          play('rustle',gain*.22,variation(.13)*.55,pan);
          play(pick('wood'),gain*.24,variation(.1)*.59,pan,.05);
        }
        if(stop)play(rolling?'crash':'drop',gain*.24,.77,pan);
        break;
      }
      case 'alert':
      case 'windup':
      case 'bearHit': {
        const {kind,id,distance,pan,driving}=value;
        // The first roar briefly clears room in the mix. It remains located
        // in the distant forest, while an imminent paw warning stays closer.
        const [event,gain,delay]=name==='alert'?['Roar',driving?.58:.72,0]:
          name==='windup'?['Warn',.34,0]:['Hit',.29,.05];
        const attenuation=name==='alert'?1/(1+.022*max(0,distance-4)):1/(1+.044*max(0,distance-4));
        if(name==='alert')duckTime=1.15;
        if(name==='bearHit'&&value.melee){
          const tool=value.melee==='tool';
          play(bearThump,(tool?.75:.63)*attenuation,(tool?.81:1)*variation(.05),pan,0,'sfx','contact:'+id);
        }
        play('bear'+event+'_'+kind,gain*attenuation,variation(.032),pan,delay,'sfx','guardian:'+id);
        break;
      }
      case 'stretch':
        play('swipe',.16,1.52);
        play('repel1',.14,.68,0,.03);
        break;
      case 'repel': {
        if(value===1){
          // Attack at contact, then two progressively smaller spring returns.
          play('repel1',.70,1.16);
          play('repel1',.32,.83,0,.135);
          play('repel1',.16,1.58,0,.267);
          break;
        }
        // Spring, double snap, spinning rush and ripped denim + sputter.
        const variants:([string,number,number]|null)[]=[null,['load',.23,1.42],['snip',.33,.77],['swipe',.37,.81],['rattle',.29,1.69]];
        const [accent,gain,pitch]=variants[value]!;
        play(accent,gain,pitch);
        play('repel'+value,.58,variation(.025),0,value===4?.075:.025);
        if(value===3)play('swipe',.26,1.31,-.46,.19);
        if(value===4)play('repel4',.29,.69,.21,.235);
        break;
      }
      case 'dog': play('bark',.47,1.1,-.18);play('bark',.39,1.24,-.22,.121);break;
      case 'trunkSnap':
        play('snap',.76,.72);play('rustle',.62,.63,0,.19);
        play(pick('wood'),.44,.61,0,.72);
        break;
      case 'trunkLand':
        play('crash',.65,.7);play('splash',.62,.85,-.32,.05);play('splash',.47,.64,.31,.18);
        break;
      case 'millBell':
        for(const delay of [0,.52,1.04]){
          play('rattle',.13,.88,-.26,delay);
          play('note',.54,.72,-.26,delay);
          play('note',.25,1.44,-.26,delay+.02);
        }
        break;
      case 'cable':
        mix.clear();driveTime=lastSpeed=0;
        play('door',.31,.9);ui('note',.28,1,.13);ui('note',.24,1.5,.36);
        break;
      case 'bedLanding':
        play(pick('wood'),.29,.90,-.09);
        play(pick('wood'),.19,1.08,.09,.045);
        gait=0;
        break;
      case 'home':
      case 'caught':
        wind=null;
        mix.clear();lastSpeed=driveTime=0;wasWet=braking=false;gait=.96;
        bearSteps.clear();
        if(name==='caught'){play('drop',.5,.75);ui('deny',.16,.78,.18)}
        else ui('tick',.17,.83);
        ui('note',.21,.75,.37);ui('note',.15,.5,.47);
        break;
      case 'sale':
      case 'prize':
        if(name==='sale')play('load',.33,.92);
        for(const [i,p] of [1,1.25,1.5,2].entries())ui('note',.205,p,.05+i*.078);
        ui('coin',.19,1.19,.3);break;
      case 'buy': ui('coin',.17,1);ui('coin',.13,1.25,.074);break;
      case 'wheel':ui('tick',.09,value);break;
      case 'equip': ui('tick',.13,.68);ui('tick',.11,1,.062);break;
      case 'deny':
        if(elapsed-lastDeny>.27||menu){ui('deny',.112,.83);lastDeny=elapsed}
        break;
      case 'shopOpen':
      case 'shopClose':
        menu=name==='shopOpen';
        mix.volume('ambience',menu?.28:1);
        mix.volume('sfx',menu?.32:1);
        ui('tick',.11,menu?.87:1.23);ui('note',.126,menu?1.26:.76,.045);break;
    }
  }

  function vehicle(s:GameState,c:Controls,dt:number,depth:number,dist:number){
    const truck=s.passengerTruck??s.truck;
    if(!truck)return;
    const id=s.ride,speed=abs(truck.speed);
    const ratio=min(1,speed/[0,6,8,10,9,13,15][id]);
    const forward=s.passenger?0:c.forward||0,throttle=abs(forward);
    driveTime+=dt;
    if(id>=5){
      // Hysteresis keeps the engine from hunting around a shift point.
      if(gear===1&&ratio>.41)gear=2;
      if(gear===2&&ratio>.73)gear=3;
      if(gear===3&&ratio<.59)gear=2;
      if(gear===2&&ratio<.31)gear=1;
      const revs=(.91+ratio*[0,2.78,1.84,1.21][gear]+throttle*.17);
      const power=(.045+.035*ratio+.016*throttle)*smooth((driveTime-.16)/.4);
      loop(id===6?'diesel':'engine',power,revs,.035,'vehicle');
      if(truck.speed<-.75&&elapsed>=reverseAt){
        play('note',.042,1.61,-.21,0,'vehicle');reverseAt=elapsed+1.85;
      }
    }else if(id===3)loop('electric',.067*ratio,.68+ratio*1.42,0,'vehicle');
    else if(id===2||id===4)loop('chain',.059*ratio,.47+ratio*1.22,.09,'vehicle');
    const rolling=min(1,dist/max(.001,dt*6));
    loop(id===1?'roll':'wheels',rolling*(depth?.035:id===1?.06:.039),.52+.9*ratio,0,'vehicle');
    if(forward<-.3&&truck.speed>5&&speed<lastSpeed-.06&&!braking&&!depth&&elapsed-lastCrash>.6&&elapsed-lastBrake>2.8){
      play('brake',id>=5?.092:.055,id>=5?1:1.3);braking=true;lastBrake=elapsed;
    }
    if(forward>0||speed<.5)braking=false;
    lastSpeed=speed;
    if(rolling){
      cargoTravel+=dist;
      if(cargoTravel>4.8){
        cargoTravel%=4.8;
        if(onBridge(s.x,s.y,layout))play(pick('wood'),.081,.77,side*.14);
        else if(!s.passenger&&s.cargo.length&&random()<.52)play('rattle',.089*rolling,variation(.13),-.27);
      }
    }
  }

  function update(s:GameState,c:Controls,dt:number,dist:number){
    if(paused)return;
    // Fade stationary world audio once, keeping page turns audible.
    if(s.mapPaused&&!mapPaused){mix.clear();sounds.reset()}
    mapPaused=s.mapPaused;
    // One immediate press before the paper itself starts moving. The rustle
    // and fold still follow the animation, including when it's reversed.
    if(c.map&&!s.rescue&&!s.defeat&&!s.rideHome)ui('tick',.13,s.mapOpen?1.07:.8);
    if(mapPaused)return;
    if(!s.mapOpen&&!s.rescue&&!s.defeat&&!s.rideHome&&!s.reaction&&!s.seatPending){
      if(c.camera)ui('tick',.17,s.thirdPerson?.75:1.26);
      if(c.shutter)ui('tick',.17,1.42);
    }
    elapsed+=dt;
    duckTime=max(0,duckTime-dt);
    // Briefly make room for a roar or a local hit, leaving the SFX bus intact.
    mix.volume('ambience',menu?.28:duckTime>.01?.48:s.mapOpen?.55:1);
    mix.volume('vehicle',duckTime>.01?.68:1);
    // The roar may be aimed at a teammate. Only the local pursuit changes key.
    const chase=!!s.chase&&!s.defeat&&!s.rideHome;
    const backing=s.defeat?0:duckTime>.01?.42:menu||s.mapOpen?.6:chase?.875:1;
    mix.music(chase,musicGain*backing);
    const dx=riverX(layout,s.y)-s.x;
    const room=buildings.some(h=>h.contains(s.x,s.y));
    const cave=abs(s.x-den.x)<4.6&&s.y<den.y+3.85&&s.y>den.y-4;
    const seated=s.driving||s.passenger;
    const outdoors=room||cave?.26:seated?.58:1;
    const water=1-smooth((abs(dx)-4)/21);
    const depth=seated?waterDepth(layout,s.x,s.y):s.wading;
    if(s.stroke?.saw&&!s.stroke.ending){
      const hand=s.stroke.tool===3;
      loop(hand?'saw':'chainsaw',s.stroke.landed?.34:.21,hand?1:s.axe===7?1.16:.92,.16,'sfx');
    }
    loop('forest',(.072+.034*(1-water))*outdoors,1,-.15);
    loop('river',.181*water*outdoors,1,panTo(s,s.x+dx,s.y)*min(1,abs(dx)/8));
    if(depth>0&&!wasWet&&dist>.001)play('splash',seated?.49:.349,variation());
    if(!depth&&wasWet&&dist>.001&&!seated)play(pick('wet'),.26,1.16);
    shakeSound(lastShake,s.shakeTime);
    lastShake=s.shakeTime;
    wasWet=depth>0;
    if(depth&&dist>.002)loop('swash',seated?.206:.059+.052*depth,.86+dist*1.4,0,'sfx');
    if(s.rideHome){
      loop('engine',.062*smooth((1-s.rideHome.progress)/.03),.64,0,'vehicle');
    }else {
      if(wind){
        const phase=s.flip;
        if(!s.trick||!s.skating||!s.air||phase>.75)wind=null;
        else if(phase>=wind[pass][0]){
          const [,gain,rate,pan]=wind[pass++];
          play('swipe',gain*.72,rate,pan);
          if(pass===wind.length)wind=null;
        }
      }
      if(s.skating){
        const grounded=!s.air||s.onBed||s.onRock;
        const roll=grounded?min(1,dist/max(.001,dt*9)):0;
        if(roll)loop('roll',roll*(depth?.05:.14),.69+.62*roll,0,'vehicle');
      }else if(seated)vehicle(s,c,dt,depth,dist);
      else if(dist>.0001&&!s.defeat){
        gait+=dist*(depth?.78:.67);
        if(gait>=1){
          gait%=1;side*=-1;
          const floor=floorAt(s,depth,room,cave,dx);
          const level=depth?.193+.075*depth:floor==='grass'?.185:floor==='dirt'?.209:.251;
          play(pick(floor),level*variation(.083),variation(.084)*(1-depth*.135),side*(depth?.245:.105));
          if(s.carrying&&side>0)play('rustle',.106,variation(),.21,.104);
        }
      }
    }
    for(const b of s.bears){
      // Left and right forepaws touch down half a cycle apart. Skip
      // airborne knockback, standing attacks and the separate rake sounds.
      const step=Math.floor((b.gait??0)*2);
      const last=bearSteps.get(b)??0;
      bearSteps.set(b,step);
      if(!b.walking||b.stun||b.drag||step<=last)continue;
      const d=hypot(s.x-b.x,s.y-b.y),range=b.chasing?17:10;
      if(d<range)play(pick('dirt'),(b.chasing?.38:.22)*(1-d/range),b.kind==='heavy'?.51:.59,panTo(s,b.x,b.y));
    }
    if(s.remotePeers?.size)nearbyPlayers(s);
    mix.finish(cave);
  }
  return {ready:mix.ready,cue,peerTreeHit,update,manual,page,hover,enable,cover:()=>createCoverAudio(mix),
    start(){mix.start();cue('enter')},pause:mix.pause};
}
