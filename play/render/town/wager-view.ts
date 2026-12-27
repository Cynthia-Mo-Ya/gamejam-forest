import type {GameState} from '../../../packages/simulation/state.ts';
import type {Log} from '../../../packages/physics/timber-types.ts';
import type {Ground} from '../../../packages/core/geography.ts';
import * as T from '../../vendor/three.module.min.js';
import {releaseClone,releaseModel} from '../release-view.ts';
import {logPrice,rugTop,lockedStake} from '../../../packages/gameplay/casino.ts';
import {coinSign} from '../../ui/ink-digits.ts';

interface Marker {
  node:HTMLSpanElement;shade:T.Mesh;amount:number;x:number;y:number;top:number;width:number;height:number;
  leftPx?:number;topPx?:number;stemPx?:number;waiting?:boolean;
}

// Place the nearest labels first. Lift a label only where the projected
// logs overlap, keeping its marker pointed at the actual piece of wood.
function arrange(labels:Marker[],width:number,height:number){
  labels.sort((a,b)=>b.y-a.y);
  for(let i=0;i<labels.length;i++){
    const a=labels[i];
    let y=a.y;
    if(Math.abs(a.x-width/2)<a.width/2+9&&y>height/2-9&&y-a.height<height/2+9)
      y=height/2-10;
    for(let j=0;j<i;j++){
      const b=labels[j];
      if(Math.abs(b.x-a.x)<(b.width+a.width)/2+5&&Math.abs(y-b.top)<a.height+4)
        y=b.top-a.height-4;
    }
    a.top=y;
    const left=Math.round(a.x-a.width/2),top=Math.round(y-a.height),stem=Math.round(a.y-y+6);
    if(a.leftPx!==left||a.topPx!==top){
      a.leftPx=left;a.topPx=top;
      a.node.style.transform='translate3d('+left+'px,'+top+'px,0)';
    }
    if(a.stemPx!==stem){
      a.stemPx=stem;
      a.node.style.setProperty('--stem',stem+'px');
    }
  }
}

export function wagerView(scene:T.Scene,canvas:HTMLCanvasElement,ground:Ground){
  const strip=document.createElement('canvas');
  strip.width=256;strip.height=64;
  const pen=strip.getContext('2d')!;
  pen.filter='blur(8px)';pen.fillRect(18,18,220,28);
  const shadow=new T.Mesh(new T.PlaneGeometry(.88,2.74),
    new T.MeshBasicMaterial({map:new T.CanvasTexture(strip),transparent:true,opacity:.49,depthWrite:false}));
  shadow.rotation.x=-Math.PI/2;
  const layer=document.createElement('div');
  layer.className='rg-wagers';canvas.after(layer);
  const markers=new Map<Log,Marker>(),point=new T.Vector3();
  function create(log:Log){
    const shade=shadow.clone(),node=document.createElement('span');
    scene.add(shade);layer.append(node);
    const marker:Marker={node,shade,amount:0,x:0,y:0,width:0,height:0,top:0};
    markers.set(log,marker);
    return marker;
  }
  const labels:Marker[]=[];
  function update(s:GameState,camera:T.Camera){
    const table=s.roulette;
    if(!table.logs.length&&!markers.size)return;
    labels.length=0;
    for(const [log,m] of markers)if(!table.logs.includes(log)){
      releaseClone(m.shade);m.node.remove();markers.delete(log);
    }
    if(!table.logs.length)return;
    const visible=s.shop==='Z'&&!s.mapOpen&&!s.rideHome;
    if(layer.hidden===visible)layer.hidden=!visible;
    const width=innerWidth,height=innerHeight;
    if(visible)camera.updateMatrixWorld();
    for(const log of table.logs){
      const m=markers.get(log)??create(log),{shade,node}=m;
      const {x,y,height:centre,axis,radius}=log;
      const floor=ground(x,y)+rugTop;
      shade.visible=centre-radius<floor+.08;
      shade.rotation.z=Math.atan2(axis.x,axis.z);
      shade.position.set(x-96,floor+.002,y-64);
      shade.scale.x=radius/.21;
      if(!visible)continue;
      point.set(x-96,centre+radius,y-64).project(camera);
      const hidden=Math.abs(point.x)>1||Math.abs(point.y)>1||Math.abs(point.z)>1;
      if(node.hidden!==hidden)node.hidden=hidden;
      if(hidden)continue;
      const amount=logPrice(log);
      if(amount!==m.amount){
        node.replaceChildren(coinSign(),String(amount));
        m.amount=amount;
      }
      const waiting=!!table.round?.rolling&&!lockedStake(table,log);
      if(waiting!==m.waiting){
        node.classList.toggle('waiting',waiting);
        m.waiting=waiting;
      }
      m.x=(point.x+1)*width/2;
      m.y=(1-point.y)*height/2-10;
      labels.push(m);
    }
    for(const m of labels){
      m.width=m.node.offsetWidth;m.height=m.node.offsetHeight;
      m.x=Math.max(m.width/2+3,Math.min(width-m.width/2-3,m.x));
    }
    arrange(labels,width,height);
  }
  update.dispose=()=>{
    for(const m of markers.values())releaseClone(m.shade);
    markers.clear();labels.length=0;
    shadow.material.map?.dispose();
    releaseModel(shadow);
    layer.remove();
  };
  return update;
}
