import type {Ground,Geography} from '../../../packages/core/geography.ts';
import type {GameState} from '../../../packages/simulation/state.ts';
import type {Vector3} from 'three';
import {entrances,smooth} from '../../../packages/gameplay/travel.ts';
import {shopFixtures,shopWindows} from '../../../packages/world/town-collision.ts';

const {abs,min,max}=Math;

// Slide along the first cabinet face and ease out past its corner. Check
// the resulting segment again since the slide can hit a second cabinet.
type Footprint=readonly [number,number,number,number,...unknown[]];
interface Shop {kind:string;open:boolean;west:boolean;half:number;depth:number;boxes:Footprint[];x:number;y:number;floor:number}

function clearBoom(boxes:Footprint[],u:number,v:number,du:number,dv:number){
  for(let pass=0;pass<2;pass++){
    let su=1,sv=1;
    for(const [x,y,w,d] of boxes){
      const a=w/2+.14,b=d/2+.14;
      const tu=du?(x-u-Math.sign(du)*a)/du:-Infinity;
      const tv=dv?(y-v-Math.sign(dv)*b)/dv:-Infinity;
      const t=max(tu,tv);
      if(t<0||t>=1)continue;
      const gap=max(abs(x-u-t*du)-a,abs(y-v-t*dv)-b);
      if(gap>=.18||(pass&&gap>0))continue;
      const limit=t+(1-t)*smooth(gap/.18);
      // At a corner, ease both axes to the same point before changing
      // the sliding face. Otherwise the view pops across the cabinet.
      const blend=smooth(abs(tu-tv)/.23);
      su=min(su,limit+(pass||tu>=tv?0:blend*(1-limit)));
      sv=min(sv,limit+(pass||tv>=tu?0:blend*(1-limit)));
    }
    if(su===1&&sv===1)break;
    du*=su;dv*=sv;
  }
  return [du,dv];
}

export function shopCamera(layout:Geography,ground:Ground){
  const shops:Shop[]=[];
  for(const kind of Object.keys(shopWindows)){
    const bounds=layout.buildings_minxy_maxxy?.[kind],door=layout.nodes?.[entrances[kind]];
    if(!bounds||!door)continue;
    const [x0,y0,x1,y1]=bounds,west=door.x===x0;
    const half=(west?y1-y0:x1-x0)/2,depth=west?x1-x0:y1-y0;
    const boxes:Footprint[]=shopFixtures(kind);
    const open=kind==='garage';
    if(!open)for(const side of [-1,1])boxes.push([side*(half+1.2)/2,0,half-1.2,.56]);
    shops.push({kind,open,west,half,depth,boxes,x:door.x,y:door.y,floor:ground(door.x,door.y)});
  }
  return (position:Vector3,aim:Vector3,s:GameState)=>{
    if(!s.thirdPerson||s.driving)return;
    for(const {kind,open,west,half,depth,boxes,x,y,floor} of shops){
      const u=west?s.y-y:s.x-x,v=west?s.x-x:s.y-y;
      if(open){
        // The high loading view follows the vehicle bed through the open
        // sides. Blend under the trusses before the boom reaches the roof.
        const cu=position.z+64-y,cv=position.x+96-x;
        const gap=max(min(u,cu)-half,-half-max(u,cu),min(v,cv)-depth,-max(v,cv));
        if(gap>5)continue;
        position.y-=smooth((5-gap)/3)*max(0,position.y-floor-5.38);
        const [du,dv]=clearBoom(boxes,u,v,cu-u,cv-v);
        position.x=s.x-96+dv;position.z=s.y-64+du;
        return;
      }
      if(s.onBed)continue;
      if(abs(u)>=half||v>=depth||v<=-6)continue;
      // Track the camera as well as the player. It follows through the
      // doorway several steps later, both on the way in and on the way out.
      const approach=v>=0?1:smooth((v+6)/2)*smooth((2.8-abs(u))/1.8);
      if(!approach)continue;
      // Shorten the normal follow arm as we approach the wheel and rug.
      // Neither betting nor spinning changes the camera or its aim.
      const facing=kind==='prize'?smooth((Math.cos(s.yaw??0)-.24)/.62):0;
      const closeUp=facing*smooth((v-3.3)/3.9);
      const atBowl=kind==='prize'?smooth((-.35-u)/1.85):0;
      const reach=1-.16*approach-(.32+.23*atBowl)*closeUp;
      let cu=u+reach*(west?position.z+64-s.y:position.x+96-s.x);
      let cv=v+reach*(west?position.x+96-s.x:position.z+64-s.y);
      const gap=max(0,min(v,cv),-max(v,cv));
      const portal=smooth((1.9-abs(u))/1.05)*smooth((1.85-gap)/1.4);
      cu-=portal*(cu-max(-.46,min(.46,cu)));
      if(v>=0){
        cu=max(.45-half,min(half-.45,cu));
        cv=min(depth-.45,cv);
      }
      const [du,dv]=clearBoom(boxes,u,v,cu-u,cv-v);
      position.x=s.x-96+(west?dv:du);
      position.z=s.y-64+(west?du:dv);
      const ceiling=floor+2.29-.22*portal+.18*closeUp;
      position.y-=approach*max(0,position.y-ceiling);
      // As the camera retracts, keep the avatar in view instead of looking
      // past the top of the logger's head.
      const close=.8*(1-closeUp)*smooth(1-Math.hypot(du,dv)/1.9);
      aim.x+=(s.x-96-aim.x)*close;
      aim.z+=(s.y-64-aim.z)*close;
      aim.y-=approach*max(0,aim.y-floor-1.9);
      return;
    }
  };
}
