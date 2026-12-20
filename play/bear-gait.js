// A cycle is the interval between successive contacts of the same forepaw.
// Patrol, pursuit and the short sprint travel at different speeds. The bear
// covers most of the difference with a longer stride, not quicker footfalls.
const shoulder={ranger:2.02,heavy:2.29,brush:1.91,river:1.84};
export const bearSize=kind=>(shoulder[kind]??shoulder.ranger)/shoulder.ranger;
export function strideLength(kind,speed){
  const size=bearSize(kind);
  return Math.max(2.3*size+.33*Math.max(0,speed-2.3*size),speed/2.3);
}
export function advanceGait(b,dt){
  const distance=Math.hypot(b.x-b.stepX,b.y-b.stepY);
  if(!b.walking||b.stun||b.flight||dt<=0||!(distance>1e-6)){
    b.walking=false;
    return;
  }
  b.stride=strideLength(b.kind,distance/dt);
  b.gait+=distance/b.stride;
}
