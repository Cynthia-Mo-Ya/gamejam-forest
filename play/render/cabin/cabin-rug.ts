import type * as T from 'three';
import {group,box,contact} from './cabin-kit.ts';

// A low, plain woven mat with a bound edge and short undyed fringe.
export function rug(parent:T.Object3D){
  const g=group(parent,'WovenMat',0,0,.68);
  contact(g,0,.002,0,5.68,3.88,.53);
  box(g,0x897057,0,.011,0,4.54,.019,2.82,.008).castShadow=false;
  box(g,0xb49b78,0,.021,0,4.45,.005,2.74,0).castShadow=false;
  for(const side of [-1,1]){
    for(const x of [1.98,2.06])
      box(g,0x86745b,side*x,.024,0,.035,.003,2.74,0).castShadow=false;
    for(let i=-19;i<=19;i++){
      const length=.096+.018*Math.sin(i*7+side);
      box(g,0xc1aa84,side*(2.265+length/2),.008,i*.07,length,.012,.037,0).castShadow=false;
    }
  }
}
