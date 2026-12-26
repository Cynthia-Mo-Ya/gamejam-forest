import type {Mixer,Sample} from './mixer.ts';
export type CoverSound='board'|'back'|'pop'|'gear'|'choose'|'hover';

// A soft impact opens into a little rubbery pitch bend. The mixer caches one
// sample at G4, then transposes it like the mallets in the forest score.
function beanPop(rate:number){
  const samples=new Float32Array(Math.round(.19*rate));
  const {sin,cos,exp,PI,min}=Math;
  let phase=0;
  for(let i=0;i<samples.length;i++){
    const t=i/rate;
    phase+=2*PI*392/rate*(1-.63*exp(-36*t)*cos(49*t));
    const tone=sin(phase)+.21*sin(2*phase)*exp(-26*t);
    const tap=.23*sin(3.73*phase)*exp(-120*t);
    samples[i]=min(1,t/.002,(samples.length-1-i)/(.024*rate))*(.81*tone*exp(-19*t)+tap);
  }
  return samples;
}

// Start only the shared mixer on the first gesture. The score, world sounds
// and gameplay entrance cue are still started by audio.start() on entry.
export function createCoverAudio(mix:Pick<Mixer,'play'|'start'>){
  let disposed=false,nextHover=0;
  function sound(sample:Sample,gain:number,pitch:number,pan=0,delay=0,slot:Sample=sample){
    mix.play(sample,gain,pitch,pan,delay,'ui','cover:'+slot);
  }
  function play(cue:CoverSound,index=0){
    if(disposed)return;
    const now=performance.now();
    if(cue==='hover'){
      if(now<nextHover)return;
      nextHover=now+120;
      sound('block',.061,index?1.08:1.34);
      return;
    }
    if(cue!=='pop')mix.start();
    nextHover=now+180;
    switch(cue){
      case 'board':
        sound(index?'wood3':'wood1',.32,index?1.08:1.28);
        sound('block',.21,index?.67:.8,-.05,.008);
        sound('swipe',.105,.52,.23,.046);
        break;
      // The scene emits each pop when its own label opens, even on slow frames.
      case 'pop':
        sound(beanPop,.195,index?1.5:1,index?.13:-.08,0,'pop'+index);
        break;
      case 'choose':
        sound(beanPop,.20,index?1.5:1,0,0,'select');
        sound('marimba',.112,784/440,.06,.049);
        break;
      case 'back':
        sound('block',.14,.8);
        sound('swipe',.083,.65,-.19,.01);
        sound('wood2',.19,1.17,0,.21);
        break;
      case 'gear':
        sound('snip',.105,1.14,.25);
        sound('tick',.11,1.04,.25,.04);
        break;
    }
  }
  // No private context or timers. Let the last short click ring out without
  // clearing other UI sounds or cutting off a newly started game.
  return {play,dispose(){disposed=true}};
}
