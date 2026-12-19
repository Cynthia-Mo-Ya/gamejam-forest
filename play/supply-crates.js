import * as T from './vendor/three.module.min.js';
import {batchRigid} from './batch.js';

// Carry the four pickup categories over to small parcels at the same points.
export function supplyCrates(scene,items,ground){
  const colors={deer:0x378669,fox:0xc94826,hare:0xe6a433,owl:0x577ab0};
  const packs=new Map();
  const crates=items.map(p=>{
    if(!packs.has(p.kind)){
      const group=new T.Group();
      function block(x,y,z,w,h,d,color){
        const part=new T.Mesh(new T.BoxGeometry(w,h,d),new T.MeshStandardMaterial({color}));
        part.position.set(x,y,z);part.castShadow=part.receiveShadow=true;group.add(part);
      }
      block(0,.29,0,.78,.58,.56,0xb97142);
      block(0,.55,0,.83,.14,.6,colors[p.kind]);
      for(const x of [-.25,.25])block(x,.31,0,.065,.65,.62,0xffdd99);
      block(0,.46,.302,.12,.17,.055,0x483424);
      packs.set(p.kind,batchRigid(group));
    }
    const crate=packs.get(p.kind).clone();
    crate.name='SupplyCrate';
    crate.position.set(p.x-96,ground(p.x,p.y),p.y-64);
    crate.rotation.y=p.x*1.82;
    scene.add(crate);return crate;
  });
  return s=>crates.forEach((o,i)=>{
    const p=items[i];
    o.visible=!p.cooldown&&Math.hypot(s.x-p.x,s.y-p.y)<58;
  });
}
