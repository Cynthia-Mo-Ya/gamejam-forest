import type {Point} from '../core/math.ts';
import type {Geography,Landmark,Road} from '../core/geography.ts';
import {crossings,passable} from './travel.ts';
// Project onto a continuous polyline, then look ahead by metres instead of
// vertices. The curve samples are closer together on the tighter bends.
const clamp = (t:number) => Math.min(1,Math.max(0,t));
function lane(edges:Record<string,Road>,ids:string[]) {
  const segments:(Point & {dx:number;dy:number;m:number;start:number;width:number})[]=[];
  let length=0;
  for(const id of ids){
    const edge=edges[id];
    if(!edge)continue;
    for(let i=1;i<edge.path.length;i++){
      const [x,y]=edge.path[i-1],[u,v]=edge.path[i];
      const dx=u-x,dy=v-y,m=Math.hypot(dx,dy);
      if(!m)continue;
      segments.push({x,y,dx,dy,m,start:length,width:edge.width});
      length+=m;
    }
  }
  return (p:Point,lookAhead:number)=>{
    let d2=Infinity,at=0,half=0;
    for(const s of segments){
      const x=p.x-s.x,y=p.y-s.y;
      const t=clamp((x*s.dx+y*s.dy)/(s.m*s.m));
      const d=(x-t*s.dx)**2+(y-t*s.dy)**2;
      if(d<d2){d2=d;at=s.start+t*s.m;half=s.width/2}
    }
    const goal=Math.max(0,Math.min(at+lookAhead,length));
    const s=segments.find(s=>s.start+s.m>=goal);
    if(!s)return null;
    const t=(goal-s.start)/s.m;
    return {x:s.x+t*s.dx,y:s.y+t*s.dy,edge:Math.sqrt(d2)-half,remaining:length-at,at,dx:s.dx/s.m,dy:s.dy/s.m};
  };
}
type Projection=NonNullable<ReturnType<ReturnType<typeof lane>>>;
type Traveller=Point & {cargo?:unknown[];driving?:boolean;lastShop?:string};
export function freight(layout:Geography){
  const {edges={},nodes={}}=layout;
  const junction=nodes[0];
  const north=lane(edges,junction?['N0','0U','UF','FT']:['NU','UF','FT']);
  const middle=lane(edges,junction?['Q0','0X','XM','MF','FT']:['QX','XM','MF','FT']);
  const south=lane(edges,['HW','WJ','JX','XM','MF','FT']);
  const village=lane(edges,['T1','12','23','34','45']);
  const uphill=lane(edges,['FT']);
  // The two road strips overlap at the X. Keep the incoming route through
  // that overlap, then follow whichever exit the player actually takes.
  const approach=new WeakMap<Point,"N"|"Q">();
  const nearJunction=(p:Point)=>junction&&Math.abs(p.x-junction.x)<=18&&Math.abs(p.y-junction.y)<=20;
  function branch(p:Point,a:Projection,b:Projection){
    const nearest=a.edge<=b.edge?a:b;
    if(!nearJunction(p)){approach.delete(p);return nearest}
    if(a.edge<=0&&b.edge<=0&&approach.has(p))return approach.get(p)==='N'?a:b;
    approach.set(p,nearest===a?'N':'Q');
    return nearest;
  }
  const shopStops=['L','V','Y','I','Z'];
  const stops=nodes.F?shopStops.map((key,i)=>{
    const pullout=nodes[String(i+1)];
    return {key,door:nodes[key],pullout,at:village(pullout,0)!.at};
  }):[];
  // Along the climb use the circular bell radius. The protected shop road
  // starts beyond the mill, so the outside of the last bend stays in play.
  const safe=(p:Point)=>!!nodes.F&&!!nodes.T&&(Math.hypot(p.x-nodes.T.x,p.y-nodes.T.y)<13||
    (p.x>nodes.T.x-11&&p.y<=nodes.T.y)||p.x>nodes.T.x+24);
  // Project actual displacement onto the road's heading. At the start of
  // the hairpin the road runs *away* from the mill for more than 40 m.
  function towardTown(p:Point,dx:number,dy:number){
    if(!nodes.T)return 0;
    // Both through routes run east, even though the bends at the crossing
    // turn in opposite directions. Switching arms is also valid progress.
    if(nearJunction(p)&&p.y<=nodes.X.y)return dx;
    const climb=nodes.F&&p.x>=nodes.F.x-3&&uphill(p,0);
    if(climb&&climb.edge<6)return dx*climb.dx+dy*climb.dy;
    // The stone-bridge approach curves north on the way out, then briefly
    // runs southwest on the opposite bank before joining the mountain road.
    if(nodes.N&&nodes.F&&p.x>=nodes.N.x&&p.x<nodes.F.x&&p.y<nodes.F.y){
      const bend=north(p,0);
      if(bend&&bend.edge<2)return dx*bend.dx+dy*bend.dy;
    }
    if(nodes.J&&p.x>nodes.J.x&&p.x<nodes.M.x&&p.y>nodes.M.y+3){
      const bend=south(p,0);
      if(bend&&bend.edge<2)return dx*bend.dx+dy*bend.dy;
    }
    const goal=nodes.M&&p.x<nodes.M.x-1?
      (nodes.U&&p.y<(nodes.U.y+nodes.M.y)/2?nodes.U:nodes.M):nodes.T;
    const x=goal.x-p.x,y=goal.y-p.y;
    return (x*dx+y*dy)/Math.max(1,Math.hypot(x,y));
  }
  function guide(p:Traveller){
    // Aim closer through the last S bend and across the freight bridge.
    // A distant marker cuts the bend and turns the cab into the end rails.
    const nearBridge=nodes.U&&Math.abs(p.x-nodes.U.x)<42;
    const look=nearJunction(p)?10:15;
    const a=north(p,nearBridge?9:look),b=middle(p,look),c=south(p,15);
    if(!a||!b||!c||!nodes.F)return null;
    const main=branch(p,a,b),route=c.edge<main.edge?c:main;
    const street=village(p,14);
    const off=p.x>nodes.N.x&&Math.min(route.edge,street?.edge??Infinity)>1;
    const climbing=p.x>=nodes.F.x-3;
    if(p.x>nodes.F.x&&street&&street.edge<route.edge-1&&p.cargo?.length){
      const back=village(p,-14)!;
      return {...back,off,label:'沿山路下行交货',remaining:street.at};
    }
    const label=route.remaining<24?'收木场交货':off?'返回车道':
      climbing?'盘山路 · 山腰交货':p.x>nodes.U.x+4?'山脚汇合，准备上坡':
      route===a?'北石桥 · 平稳护货':'倒树桥 · 对准树干过河';
    return {...route,off,label};
  }
  function stores(p:Traveller){
    const travel=village(p,14);
    if(!travel||!stops.length)return null;
    const next=stops.find(k=>k.at>=travel.at-6&&p.lastShop!==k.key)||stops.at(-1)!;
    const remaining=Math.max(0,next.at-travel.at);
    if(remaining<13)return p.driving?{...next.pullout,destination:next.door,label:next.door.name+' · 停稳下车'}:{...next.door,destination:next.door,label:next.door.name+' · 到门口进店'};
    return {...travel,destination:next.door,remaining,label:'沿山路去'+next.door.name};
  }
  function walking(p:Point){
    const a=north(p,10),b=middle(p,10);
    if(!b)return null;
    const travel=a&&junction?branch(p,a,b):b;
    const label=travel===a&&p.x<nodes.U.x?'北石桥':p.x<nodes.M.x?'倒树桥 · 沿树干过河':'上山交货';
    return {...travel,label};
  }
  const spans=Object.entries(crossings(layout));
  const crossing=(y:number,vehicle:boolean)=>spans.some(([id,span])=>nodes[id]&&passable(layout,id)&&
    Math.abs(y-span.y)<=span.halfWidth-(vehicle?1.1:.48)+1e-8);
  return {guide,crossing,safe,stores,walking,towardTown};
}

// Both rendered beams and vehicle contacts follow the same gaps at pullouts.
export function railLayout(layout:Geography){
  const posts:number[][]=[],rails:[number[],number[]][]=[];
  const pullouts=Array.from("12345T",k=>layout.nodes?.[k]).filter((p):p is Landmark=>!!p);
  const upper=['FT','T1','12','23','34','45'];
  for(const key of upper){
    const edge=layout.edges?.[key];if(!edge)continue;
    const {path,width}=edge;
    const line=[{x:path[0][0],y:path[0][1]}];
    // Uniform samples also cover long straight stretches.
    let next=3;
    for(let j=1;j<path.length;j++){
      const [x,y]=path[j-1],[u,v]=path[j],len=Math.hypot(u-x,v-y);
      while(next<len){
        line.push({x:x+(u-x)*next/len,y:y+(v-y)*next/len});
        next+=5;
      }
      next-=len;
    }
    line.push({x:path.at(-1)![0],y:path.at(-1)![1]});
    for(const side of [-1,1]){
      let last=null;
      for(let i=1;i<line.length-1;i++){
        const {x,y}=line[i],a=line[i-1],b=line[i+1];
        const turn=Math.atan2(b.y-a.y,b.x-a.x);
        const d=side*(width/2+.55);
        const px=x-d*Math.sin(turn),py=y+d*Math.cos(turn);
        if(pullouts.some(p=>Math.hypot(p.x-px,p.y-py)<14)){last=null;continue}
        const post=[px,py,turn];
        posts.push(post);
        if(last&&Math.hypot(last[0]-post[0],last[1]-post[1])<9)
          rails.push([last,post]);
        last=post;
      }
    }
  }
  return {posts,rails};
}
