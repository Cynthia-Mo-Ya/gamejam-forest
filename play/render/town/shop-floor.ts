import type {Valley} from '../../data/valley.ts';
import type {ShopRoom} from './shop-kit.ts';
import * as T from '../../vendor/three.module.min.js';
import {showroom} from '../../../packages/gameplay/fleet.ts';
import {shopFixtures} from '../../../packages/world/town-collision.ts';

// Keep the timber grain exposed. One translucent layer anchors the furniture
// and marks the four parking bays without adding drawn emblems to the aisle.
export function shopFloor(r:ShopRoom,layout:Valley){
  if(typeof document==='undefined')return;
  const {kind,width,depth}=r,scale=56;
  const canvas=document.createElement('canvas');
  canvas.width=width*scale;canvas.height=depth*scale;
  const c=canvas.getContext('2d')!;
  c.setTransform(scale,0,0,-scale,canvas.width/2,canvas.height);
  if(kind==='garage'){
    c.strokeStyle='#f6ebd3aa';c.lineWidth=.063;
    for(const {dx,dy,yaw,length,width,offset} of showroom(layout)){
      const w=width+.74,d=length+.68;
      c.save();c.translate(dy,dx);c.rotate(-yaw);
      c.strokeRect(-w/2,offset-d/2,w,d);
      c.restore();
    }
  }
  for(const [u,v,w,d,label] of shopFixtures(kind)){
    const round=label==='Shop_Wheel';
    c.fillStyle='#1f160e0b';
    for(let i=0;i<12;i++){
      const bleed=i*.036-(kind==='prize'?.14:0);
      if(round){
        c.beginPath();c.arc(u,v,w/2+bleed,0,Math.PI*2);c.fill();
      }else c.fillRect(u-w/2-bleed,v-d/2-bleed,w+2*bleed,d+2*bleed);
    }
  }
  const map=new T.CanvasTexture(canvas);map.colorSpace=T.SRGBColorSpace;map.anisotropy=4;
  const m=new T.Mesh(new T.PlaneGeometry(width,depth),new T.MeshLambertMaterial({
    map,transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1
  }));
  m.position.set(...r.at(0,depth/2,kind==='garage'?.002:.006));
  m.rotation.set(-Math.PI/2,r.front,0,'YXZ');m.receiveShadow=true;m.renderOrder=-2;
  r.g.add(m);
}
