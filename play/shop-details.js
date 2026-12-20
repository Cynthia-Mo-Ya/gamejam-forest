import {wheelU,wheelDepth,rugU,rugDepth} from './casino.js';
import * as T from './vendor/three.module.min.js';

const iron=0x474745,linen=0xeee3cb,brass=0x997c52;
const glow=new T.MeshBasicMaterial({color:0xffefcf});
const styles={
  tools:[3.74,0x504942,'工具铺'],pets:[3.58,0x596961,'宠物店'],
  prize:[3.66,0x444c46,'响木赌场'],denim:[4.4,0x485561,'牛仔裤店']
};

function pendant(r,u,v,h,color){
  const lift=r.kind==='denim'?.52:0;
  r.stick(iron,u,v,h,u,v,2.81+lift,.018);
  r.cyl(brass,u,v,2.795+lift,.071,.142);
  r.cyl(color,u,v,2.654+lift,.31,.196,'h',.095,16);
  r.cyl(linen,u,v,2.553+lift,.297,.012).material=glow;
  r.orb(linen,u,v,2.546+lift,.084,.054,.084).material=glow;
}

export function shopDetails(r){
  const [eave,color,title]=styles[r.kind];
  const lights=r.kind==='prize'?[[wheelU,wheelDepth],[rugU,rugDepth]]:
    r.kind==='pets'?[[-2.5,9],[2.5,9]]:[[-2.15,8.7],[2.15,8.7]];
  for(const [u,v] of lights)pendant(r,u,v,eave-.437,color);
  r.sign(title,0,.289,2.716,1.494,.32,color,linen,'back');
}
