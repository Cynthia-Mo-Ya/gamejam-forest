import {smooth} from '../../packages/gameplay/travel.ts';
const {min,max,sin,cos}=Math;

// Short contact transient and a soft low thump under the bear's grunt.
export function bearThump(rate:number){
  const samples=new Float32Array(Math.round(.15*rate));
  let phase=0;
  for(let i=0;i<samples.length;i++){
    const t=i/rate;
    phase+=2*Math.PI/rate*(104+362*Math.exp(-110*t));
    const tap=(sin(8.1*phase)+sin(12.3*phase))*.17*Math.exp(-91*t);
    const thud=(sin(phase)+.23*sin(2.1*phase))*.66*Math.exp(-25*t);
    samples[i]=smooth(t/.001)*smooth((.15-t)/.04)*(tap+thud);
  }
  return samples;
}

// Soft, padded contact with a rounded attack and a short low-mid tail.
export function damageThud(rate:number){
  const duration=.16;
  const samples=new Float32Array(Math.round(duration*rate));
  const turn=2*Math.PI/rate;
  let seed=103,noise=0;
  for(let i=0;i<samples.length;i++){
    const t=i/rate,p=i*turn;
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    noise+=.27*(seed/2147483648-1-noise);
    const tap=.95*noise*Math.exp(-43*t);
    const thud=.58*sin(164*p)*Math.exp(-29*t)+.32*sin(279*p)*Math.exp(-43*t);
    samples[i]=smooth(t/.006)*smooth((duration-t)/.055)*Math.tanh(tap+thud);
  }
  return samples;
}

// A single soft impact, a damped rubber spring and a rising ghost whistle.
// Bake the three layers together so the whistle never retriggers the impact.
export function rescueBoing(rate:number){
  const samples=new Float32Array(Math.round(.76*rate));
  const turn=2*Math.PI/rate;
  let pop=0,spring=0,whistle=0;
  for(let i=0;i<samples.length;i++){
    const t=i/rate,u=max(0,(t-.12)/.64);
    pop+=turn*(86+410*Math.exp(-104*t));
    spring+=turn*(330-238*Math.exp(-6.7*t)*cos(2*Math.PI*t*(7.4+3*t)));
    whistle+=turn*(480+960*smooth(u)+22*sin(36*u));
    const hit=.53*Math.exp(-26*t)*sin(pop);
    const body=.46*Math.exp(-6*t)*smooth((.4-t)/.12)*(sin(spring)+.23*sin(2*spring));
    const tail=.14*sin(Math.PI*u)*Math.exp(-1.4*u)*(sin(whistle)+.18*sin(2*whistle));
    samples[i]=min(1,t/.003)*(hit+body+tail);
  }
  return samples;
}
