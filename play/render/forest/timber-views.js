import * as T from '../../vendor/three.module.min.js';
import {releaseClone} from '../release-view.js';

// A negative instance scale would reverse front faces for only one end.
// Bake that reflection once. All four species use the same cut profile.
function pairedEnds(front){
  const ends=new T.BufferGeometry(),n=front.attributes.position.count;
  for(const [name,attr] of Object.entries(front.attributes)){
    const src=attr.array,data=new Float32Array(src.length*2);
    data.set(src);data.set(src,src.length);
    if(name==='position'||name==='normal'){
      for(let i=src.length+1;i<data.length;i+=3)data[i]=-data[i];
    }
    ends.setAttribute(name,new T.BufferAttribute(data,attr.itemSize));
  }
  const indices=Array.from(front.index.array);
  for(let i=0;i<front.index.count;i+=3)indices.push(indices[i]+n,indices[i+2]+n,indices[i+1]+n);
  return ends.setIndex(indices);
}

export function timberViews(scene,model,placeLog){
  const singles=new Map(),live=new Set(),groups=[],previous=new WeakMap();
  const pose=new T.Object3D();
  let ends;
  // Form local piles, not a valley-wide batch. Allow four metres of play
  // before separating logs that already shared a pile on the previous frame.
  function fits(g,d,span){
    return d.x>=g.maxX-span&&d.x<=g.minX+span&&d.y>=g.maxY-span&&d.y<=g.minY+span;
  }
  function add(d){
    let g=previous.get(d);
    if(!g||!g.logs.length||g.kind!==d.kind||!fits(g,d,36)){
      g=groups.find(p=>p.kind===d.kind&&p.logs.length&&fits(p,d,32))
        ??groups.find(p=>p.kind===d.kind&&!p.logs.length);
      if(!g)groups.push(g={kind:d.kind,logs:[]});
      previous.set(d,g);
    }
    if(!g.logs.length){
      g.minX=g.maxX=d.x;g.minY=g.maxY=d.y;
    }else{
      g.minX=Math.min(g.minX,d.x);g.maxX=Math.max(g.maxX,d.x);
      g.minY=Math.min(g.minY,d.y);g.maxY=Math.max(g.maxY,d.y);
    }
    g.logs.push(d);
  }
  function drawGroup(g){
    const n=g.logs.length;
    // Picking up and replacing the third log should not rebuild both
    // meshes. Start a new batch at three, keep an existing pair at two.
    if(g.parts&&(n<2||g.parts[0].instanceMatrix.count<n)){
      for(const part of g.parts)releaseClone(part);
      g.parts=null;
    }
    if(!g.parts){
      if(n<3)return;
      const template=model(g.kind);
      template.updateMatrixWorld(true);
      const bark=template.getObjectByName('LogBark'),cap=template.getObjectByName('EndGrain');
      ends??=pairedEnds(cap.geometry);
      g.axis=bark.matrixWorld;
      const capacity=Math.max(8,T.MathUtils.ceilPowerOfTwo(n));
      g.parts=[bark,cap].map(source=>{
        const mesh=new T.InstancedMesh(source===cap?ends:source.geometry,source.material,capacity);
        mesh.name=source.name;
        mesh.castShadow=mesh.receiveShadow=true;
        mesh.instanceMatrix.setUsage(T.StreamDrawUsage);
        mesh.count=0;scene.add(mesh);
        return mesh;
      });
    }
    const first=g.parts[0],stored=first.instanceMatrix.array;
    let changed=n!==first.count;
    for(let i=0;i<n;i++){
      const d=g.logs[i];
      live.delete(d);
      placeLog(d,pose);
      pose.scale.set(1,d.radius/.205,d.radius/.205);
      pose.updateMatrix();
      pose.matrix.multiply(g.axis);
      // Resting logs often stay in place for minutes. Avoid uploading
      // their instance buffers again until an actual float changes.
      if(!changed)for(let k=0;k<16;k++){
        if(stored[i*16+k]!==Math.fround(pose.matrix.elements[k])){changed=true;break}
      }
      if(changed)for(const part of g.parts)part.setMatrixAt(i,pose.matrix);
    }
    if(changed)for(const part of g.parts){
      part.count=n;
      part.instanceMatrix.needsUpdate=true;
      part.computeBoundingSphere();
    }
  }
  function showTimber(s){
    live.clear();
    for(const d of s.drops)if(d.rotation)live.add(d);
    for(const d of s.cargo)if(d.rotation)live.add(d);
    if(s.carrying?.rotation)live.add(s.carrying);
    for(const g of groups)g.logs.length=0;
    if(live.size>=3||(live.size===2&&groups.length)){
      for(const d of live)if(d!==s.carrying&&!d.carrierId)add(d);
    }
    for(let i=groups.length-1;i>=0;i--){
      drawGroup(groups[i]);
      if(!groups[i].logs.length)groups.splice(i,1);
    }
    for(const [d,o] of singles)if(!live.has(d)){
      releaseClone(o);singles.delete(d);
    }
    for(const d of live){
      let o=singles.get(d);
      if(!o){
        o=model(d.kind).clone();o.scale.set(1,d.radius/.205,d.radius/.205);
        singles.set(d,o);scene.add(o);
      }
      placeLog(d,o);
    }
    return singles.get(s.carrying);
  }
  showTimber.single=d=>singles.get(d);
  return showTimber;
}
