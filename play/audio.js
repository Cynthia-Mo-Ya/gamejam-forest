import {createMixer} from './mixer.js';
import {rooms,riverX,waterDepth,onBridge,distances,smooth} from './travel.js';

const {min,max,sin,cos,abs,hypot,random}=Math;
const variation=(amount=.065)=>1+(random()*2-1)*amount;
const panTo=(s,x,y)=>.8*((y-s.y)*cos(s.yaw)-(x-s.x)*sin(s.yaw))/max(1,hypot(x-s.x,y-s.y));

// Pop and landing rates shape the deck hit. Each wind pass starts at
// a point in the jump arc [fraction, gain, rate, pan].
const trickSounds={
  kick:    {pop:1.12,land:1.34,wind:[[.24,.14,1.36, .12]]},
  heel:    {pop:1.26,land:1.46,wind:[[.19,.12,1.54,-.22],[.47,.11,1.67,-.08]]},
  shove:   {pop: .96,land:1.27,wind:[[.22,.12,1.02,-.48],[.49,.11,1.12, .48]]},
  tre:     {pop:1.18,land:1.38,wind:[[.18,.14,1.15, .35],[.42,.12,1.59,-.29]]},
  dolphin: {pop:1.32,land:1.23,wind:[[.29,.16, .92, .04]]},
  casper:  {pop:1.04,land:1.52,wind:[[.20,.11,1.65,-.15],[.55,.13,1.28, .19]]},
  backflip:{pop: .85,land:1.12,wind:[[.25,.16, .68,   0]]}
};

export function createAudio(layout,mix=createMixer()){
  const buildings=rooms(layout),lane=distances(layout),den=layout.nodes.D;
  const {play,loop}=mix;
  const variants={};
  function pick(name,n=4){
    // Choose a different take, even at a constant pace.
    const i=((variants[name]??0)+1+Math.floor(random()*(n-1)))%n;
    variants[name]=i;
    return name+(i+1);
  }
  function ui(name,level,pitch=1,delay=0){play(name,level,pitch,0,delay,'ui')}
  let nextBird=1.6,elapsed=0,lastCrash=-1,lastDeny=-1;
  let gait=.96,side=1,wasWet=false,lastSpeed=0,braking=false;
  let cargoTravel=0,gear=1,driveTime=0,reverseAt=0,menu=false,roarDuck=0;
  let wind=null,pass=0;
  const bearSteps=new Map();

  function windup(tool){
    play('swipe',tool===2?.34:.185,variation(),.18);
    const accent=tool===1?'snip':tool===5?'servo':null;
    if(accent)play(accent,tool===1?.21:.36,variation(.035),.17,tool===1?.051:0);
  }
  function cue(name,value){
    switch(name){
      case 'enter': ui('note',.19,.75);ui('note',.15,1.125,.085);break;
      case 'snap':
        play('snap',.94,variation(.018),.14);
        if(value>0){
          play('fell',.55,.96,-.17,.096);
          if(value>1)play('fell',.32,1.09,.35,.23);
          play('rustle',.24,.86,.22,.45);
        }
        break;
      case 'toolWindup': windup(value);break;
      case 'chop': {
        const {tool,last,kind}=value;
        if(tool<2)windup(tool);
        const pitch=kind==='birch'?1.12:kind==='pine'?.96:.85;
        if(tool===0)play(pick('wood'),.82,pitch*.83*variation(),.04,.105);
        else play(pick('chop'),.77,pitch*variation(),.04,tool===1?.105:0);
        if(last){
          // The timber starts tipping now. Only a manual lift plays the pickup cue.
          play('fell',.51,1,-.19,.33);
          play('rustle',.164,.86,.31,.792);
        }
        break;
      }
      case 'swipe': play('swipe',.23,variation(),.2);break;
      case 'pickup': play('lift',.51,variation(),.12);break;
      case 'pop': {
        const trick=trickSounds[value]??trickSounds.kick;
        wind=trick.wind;pass=0;
        play('tick',.23,trick.pop);
        break;
      }
      case 'land': {
        wind=null;
        const {land}=trickSounds[value]??trickSounds.kick;
        play('rattle',.22,land);play('tick',.12,land*.55,0,.034);
        break;
      }
      case 'load': play('load',.63,variation(),.08);play('rattle',.15,1,0,.06);break;
      case 'drop': play('drop',.62,variation(),-.26,.08);break;
      case 'board':
        driveTime=0;gear=1;lastSpeed=0;cargoTravel=0;reverseAt=0;
        if(value>=5){
          play('door',.40,value===6?.87:1,-.24);
          play('starter',.31,value===6?.88:1,0,.134);
        }else{play('rattle',.25,1.25);if(value===3)ui('note',.16,1.65,.07)}
        break;
      case 'leave':
        if(value>=5){play('stopMotor',.33);play('door',.4,1.05,-.24,.218)}
        else play('rattle',.21,1.14);
        break;
      case 'impact':
        if(elapsed-lastCrash>.37&&value>1.15){
          play(value>4?'crash':'rattle',min(.64,.13+value*.052),variation());
          lastCrash=elapsed;
        }
        break;
      case 'jolt': play('rattle',.32,variation());break;
      case 'alert':
      case 'windup':
      case 'bearHit': {
        const {kind,id,distance,pan,driving}=value;
        // The first roar briefly clears room in the mix. It remains located
        // in the distant forest, while an imminent paw warning stays closer.
        const [event,gain,delay]=name==='alert'?['Roar',driving?.58:.72,0]:
          name==='windup'?['Warn',.34,0]:['Hit',.29,.05];
        const attenuation=name==='alert'?1/(1+.022*max(0,distance-4)):1/(1+.044*max(0,distance-4));
        if(name==='alert')roarDuck=1.15;
        play('bear'+event+'_'+kind,gain*attenuation,variation(.032),pan,delay,'sfx','guardian:'+id);
        break;
      }
      case 'counter':
        if(value===6)break;
        if(value===0){play('swipe',.28,1.1);play(pick('wood'),.65,.71,0,.09);break}
        play('swipe',.29,1.19);play(pick('chop'),.62,.79,0,.073);
        play(value===1?'snip':value===4||value===7?'chainsaw':'load',.21,1.1,0,.045);break;
      case 'hurt': play('drop',.54,.77);ui('deny',.17,.73,.056);break;
      case 'repel': {
        // Spring, double snap, spinning rush and ripped denim + sputter.
        const variants=[null,['load',.23,1.42],['snip',.33,.77],['swipe',.37,.81],['rattle',.29,1.69]];
        const [accent,gain,pitch]=variants[value];
        play(accent,gain,pitch);
        play('repel'+value,.58,variation(.025),0,value===4?.075:.025);
        if(value===3)play('swipe',.26,1.31,-.46,.19);
        if(value===4)play('repel4',.29,.69,.21,.235);
        break;
      }
      case 'dog': play('bark',.47,1.1,-.18);play('bark',.39,1.24,-.22,.121);break;
      case 'hive': play('swipe',.24);play('wood3',.39,1.45,.11,.082);break;
      case 'sting': play('sting',value?.27:.14,1);play('deny',value?.22:.13,.68,0,.044);break;
      case 'home':
      case 'caught':
        wind=null;
        mix.clear();lastSpeed=driveTime=0;wasWet=braking=false;gait=.96;
        bearSteps.clear();
        if(name==='caught'){play('drop',.5,.75);ui('deny',.16,.78,.18)}
        ui('note',.21,.75,.37);ui('note',.15,.5,.47);
        break;
      case 'sale':
      case 'prize':
        if(name==='sale')play('load',.33,.92);
        for(const [i,p] of [1,1.25,1.5,2].entries())ui('note',.205,p,.05+i*.078);
        ui('coin',.19,1.19,.3);break;
      case 'buy': ui('coin',.17,1);ui('coin',.13,1.25,.074);break;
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

  function vehicle(s,c,dt,depth,dist){
    const id=s.ride,speed=abs(s.truck.speed);
    const ratio=min(1,speed/[0,6,8,10,9,13,15][id]);
    const throttle=abs(c.forward||0);
    driveTime+=dt;
    if(id>=5){
      // Hysteresis keeps the engine from hunting around a shift point.
      if(gear===1&&ratio>.41)gear=2;
      if(gear===2&&ratio>.73)gear=3;
      if(gear===3&&ratio<.59)gear=2;
      if(gear===2&&ratio<.31)gear=1;
      const revs=(.91+ratio*[0,2.78,1.84,1.21][gear]+throttle*.17);
      const power=(.145+.083*ratio+.036*throttle)*smooth((driveTime-.16)/.4);
      loop(id===6?'diesel':'engine',power,revs,.035,'vehicle');
      if(s.truck.speed<-.75&&elapsed>=reverseAt){
        play('note',.086,1.61,-.21,0,'vehicle');reverseAt=elapsed+.89;
      }
    }else if(id===3)loop('electric',.128*ratio,.68+ratio*1.42,0,'vehicle');
    else if(id===2||id===4)loop('chain',.145*ratio,.47+ratio*1.22,.09,'vehicle');
    const rolling=min(1,dist/max(.001,dt*6));
    loop(id===1?'roll':'wheels',rolling*(depth?.05:id===1?.17:.095),.52+.9*ratio,0,'vehicle');
    if(speed<lastSpeed-.04&&speed>2.4&&!braking&&!depth&&elapsed-lastCrash>.37){
      play('brake',id>=5?.23:.12,id>=5?1:1.3);braking=true;
    }
    if(speed>lastSpeed+.02||speed<.5)braking=false;
    lastSpeed=speed;
    if(rolling){
      cargoTravel+=dist;
      if(cargoTravel>4.8){
        cargoTravel%=4.8;
        if(onBridge(s.x,s.y,layout))play(pick('wood'),.21,.77,side*.14);
        else if(s.cargo.length&&random()<.52)play('rattle',.089*rolling,variation(.13),-.27);
      }
    }
  }

  function update(s,c,dt,dist){
    elapsed+=dt;
    roarDuck=max(0,roarDuck-dt);
    // The compressor catches peaks. This small bus dip makes the arrival roar
    // intelligible without permanently muting engine or forest feedback.
    mix.volume('ambience',menu?.28:roarDuck>.01?.48:1);
    mix.volume('vehicle',roarDuck>.01?.68:1);
    const dx=riverX(layout,s.y)-s.x;
    const room=buildings.some(h=>h.contains(s.x,s.y));
    const cave=abs(s.x-den.x)<4.6&&s.y<den.y+3.85&&s.y>den.y-4;
    const outdoors=room||cave?.26:s.driving?.58:1;
    const water=1-smooth((abs(dx)-4)/21);
    const depth=s.driving?waterDepth(layout,s.x,s.y):s.wading;
    if(s.stroke?.saw&&!s.stroke.ending){
      const hand=s.stroke.tool===3;
      loop(hand?'saw':'chainsaw',s.stroke.landed?.34:.21,hand?1:s.axe===7?1.16:.92,.16,'sfx');
    }
    loop('forest',(.072+.034*(1-water))*outdoors,1,-.15);
    loop('river',.181*water*outdoors,1,panTo(s,s.x+dx,s.y)*min(1,abs(dx)/8));
    nextBird-=dt;
    if(nextBird<0){
      if(!cave&&!s.chase)play(pick('bird',3),.055*outdoors,variation(.12),random()*1.5-.75,0,'ambience');
      nextBird=4.8+random()*6.9;
    }
    if(depth>0&&!wasWet&&dist>.001)play('splash',s.driving?.49:.349,variation());
    if(!depth&&wasWet&&dist>.001&&!s.driving)play(pick('wet'),.26,1.16);
    wasWet=depth>0;
    if(depth&&dist>.002)loop('swash',s.driving?.206:.059+.052*depth,.86+dist*1.4,0,'sfx');
    if(wind){
      const phase=s.flip;
      if(!s.trick||!s.skating||!s.air||phase>.75)wind=null;
      else if(phase>=wind[pass][0]){
        const [,gain,rate,pan]=wind[pass++];
        play('swipe',gain,rate,pan);
        if(pass===wind.length)wind=null;
      }
    }
    if(s.skating){
      const roll=min(1,dist/max(.001,dt*9));
      if(roll)loop('roll',roll*(depth?.06:.17),.63+.86*roll,0,'vehicle');
    }else if(s.driving)vehicle(s,c,dt,depth,dist);
    else if(dist>.0001){
      gait+=dist*(depth?.78:.67);
      if(gait>=1){
        gait%=1;side*=-1;
        const floor=depth?'wet':room||onBridge(s.x,s.y,layout)?'wood':
          cave||abs(dx)<8.9?'stone':s.x>layout.nodes.T.x-12||lane(s.x,s.y)[0]<.1?'dirt':'grass';
        const level=depth?.193+.075*depth:floor==='grass'?.185:floor==='dirt'?.209:.251;
        play(pick(floor),level*variation(.083),variation(.084)*(1-depth*.135),side*(depth?.245:.105));
        if(s.carrying&&side>0)play('rustle',.106,variation(),.21,.104);
      }
    }
    for(const b of s.bears){
      if(!b.chasing||b.stun){bearSteps.delete(b);continue}
      const d=hypot(s.x-b.x,s.y-b.y),last=bearSteps.get(b)??{x:b.x,y:b.y,total:0};
      last.total+=hypot(b.x-last.x,b.y-last.y);last.x=b.x;last.y=b.y;
      if(last.total>1.51){
        if(d<17)play(pick('dirt'),.33*(1-d/17),.64,panTo(s,b.x,b.y));
        last.total=0;
      }
      bearSteps.set(b,last);
    }
    let loudest=0,buzzPan=0;
    for(const b of s.bees){
      if(!b.active&&s.trees[b.index].cut)continue;
      const d=hypot(s.x-b.x,s.y-b.y);
      const volume=b.active?.225*(1-smooth(d/13)):b.cooldown?0:.043*(1-smooth(d/3.8));
      if(volume>loudest){loudest=volume;buzzPan=panTo(s,b.x,b.y)}
    }
    loop('bees',loudest,1+.09*sin(elapsed*8.4),buzzPan,'sfx');
    mix.finish(cave);
  }
  return {cue,update,start(){mix.start();cue('enter')},pause:mix.pause,
    enable(flag){mix.setEnabled(flag);if(flag)ui('tick',.13,1.25)}};
}
