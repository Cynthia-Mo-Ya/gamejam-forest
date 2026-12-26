export const howlSeconds=1.12;
export const bearProfiles:Record<string,{speed:number;delay:number}> = {
  ranger: {speed:7.55, delay:.24},
  heavy:  {speed:7.2, delay:.28},
  brush:  {speed:7.8, delay:.23},
  river:  {speed:7.6, delay:.25},
};

// A cycle is the interval between successive contacts of the same forepaw.
// Patrol, pursuit and the short sprint travel at different speeds. The bear
// covers most of the difference with a longer stride, not quicker footfalls.
const shoulder: Record<string,number>={ranger:2.02,heavy:2.29,brush:1.91,river:1.84};
export const bearSize=(kind:string)=>(shoulder[kind]??shoulder.ranger)/shoulder.ranger;
export function strideLength(kind:string,speed:number){
  const size=bearSize(kind);
  return Math.max(2.3*size+.33*Math.max(0,speed-2.3*size),speed/2.3);
}
interface Walker {
  kind: string; stepX:number; stepY:number; x:number; y:number;
  walking:boolean; stun:number; flight:unknown; stride:number; gait:number;
}
export function advanceGait(b: Walker,dt: number){
  const distance=Math.hypot(b.x-b.stepX,b.y-b.stepY);
  if(!b.walking||b.stun||b.flight||dt<=0||!(distance>1e-6)){
    b.walking=false;
    return;
  }
  b.stride=strideLength(b.kind,distance/dt);
  b.gait+=distance/b.stride;
}
