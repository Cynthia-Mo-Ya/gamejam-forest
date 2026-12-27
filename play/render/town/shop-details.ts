import {shopEaves} from '../../../packages/gameplay/travel.ts';
import type {ShopRoom} from './shop-kit.ts';
import {wheelU,wheelDepth,rugU,rugDepth} from '../../../packages/gameplay/casino.ts';
import * as T from '../../vendor/three.module.min.js';

const iron=0x474745,linen=0xeee3cb,brass=0x997c52;
const glow=new T.MeshBasicMaterial({color:0xffefcf});
const styles={
  tools:0x504942,pets:0x596961,
  prize:0x444c46,denim:0x485561
};

function pendant(r:ShopRoom,u:number,v:number,h:number,color:number){
  const lift=r.kind==='denim'?.52:0;
  r.stick(iron,u,v,h,u,v,2.81+lift,.018);
  r.cyl(brass,u,v,2.795+lift,.071,.142);
  r.cyl(color,u,v,2.654+lift,.31,.196,'h',.095,16);
  r.cyl(linen,u,v,2.553+lift,.297,.012).material=glow;
  r.orb(linen,u,v,2.546+lift,.084,.054,.084).material=glow;
}

export function shopDetails(r:ShopRoom){
  if(r.kind==='garage')return;
  const eave=shopEaves[r.kind],color=styles[r.kind];
  const lights=r.kind==='prize'?[[wheelU,wheelDepth],[rugU,rugDepth]]:
    r.kind==='pets'?[[-2.5,9],[2.5,9]]:[[-2.15,8.7],[2.15,8.7]];
  for(const [u,v] of lights)pendant(r,u,v,eave-.437,color);
  r.sign(r.title,0,.289,2.716,1.494,.32,color,linen,'back');
}
