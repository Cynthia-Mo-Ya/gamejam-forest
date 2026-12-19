/* Run from the repo root with a current Node version. Uses the game's GLTFLoader. */
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {GLTFLoader} from '../../play/vendor/GLTFLoader.js';
import {Vector3, Box3, Raycaster} from '../../play/vendor/three.module.min.js';
const loader=new GLTFLoader(),bounds=o=>new Box3().setFromObject(o,true);
const up=new Vector3(0,1,0), down=new Vector3(0,-1,0);
const stats=[];
for(const [name,count] of Object.entries({board:4,scooter:2,trike:3,truck:4,semirig:10})){
 const bytes=readFileSync('assets/vehicles/'+name+'.glb');
 const {scene}=await loader.parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),'');
 const node=k=>scene.getObjectByName(k);
 scene.updateMatrixWorld(true);
 const wheels=[];let tris=0;
 scene.traverse(o=>{
  if(!o.isMesh)return;
  if(o.name.startsWith('Wheel_'))wheels.push(o);
  const {position:p,normal:n,color:c}=o.geometry.attributes;
  assert(c?.normalized&&o.material.vertexColors&&n?.count===p.count&&c.count===p.count);
  const ix=o.geometry.index;
  const a=new Vector3(),b=new Vector3(),v=new Vector3();
  tris+=ix.count/3;
  for(let i=0;i<p.count;i++)assert(Math.abs(v.fromBufferAttribute(n,i).length()-1)<1e-5);
  for(let i=0;i<ix.count;i+=3){
   a.fromBufferAttribute(p,ix.getX(i));b.fromBufferAttribute(p,ix.getX(i+1));v.fromBufferAttribute(p,ix.getX(i+2));
   assert(a.sub(v).cross(b.sub(v)).length()>1e-12,name+' has degenerate geometry');
  }
 });
 assert.equal(wheels.length,count);
 for(const o of wheels){
  const pivot=o.getWorldPosition(new Vector3());
  for(const theta of [0,-Math.PI/2,0]){
   o.rotation.z=theta;scene.updateMatrixWorld(true);
   const box=bounds(o),center=box.getCenter(new Vector3());
   assert(Math.abs(box.min.y)<.002&&Math.abs(center.x-pivot.x)<.002&&Math.abs(center.y-pivot.y)<.002,o.name);
  }
 }
 const bed=node('Bed'),gate=node('Tailgate');
 if(name==='board'||name==='scooter'){
  assert(!bed&&!gate);assert(node(name==='board'?'Stand':'Pillion'));
 }else{
  assert(bed&&gate);
  // Probe the entire usable interior, not just the centre anchor.
  const [hx,hz]={trike:[.65,.49],truck:[1.34,.77],semirig:[4.49,1.09]}[name];
  const pos=bed.getWorldPosition(new Vector3());
  for(let i=-5;i<=5;i++)for(let j=-3;j<=3;j++){
   const top=pos.clone().addScaledVector(up,6);top.x+=hx*i/5;top.z+=hz*j/3;
   const hit=new Raycaster(top,down).intersectObject(scene,true)[0];
   assert(hit&&Math.abs(hit.point.y-pos.y)<.0002,name+' blocked load space');
  }
  const hinge=gate.getWorldPosition(new Vector3()),box=bounds(gate);
  gate.rotation.z=Math.PI/2;scene.updateMatrixWorld(true);
  const open=bounds(gate);assert(open.min.x<box.min.x-.25&&Math.abs(open.max.y-hinge.y)<.13);
  gate.rotation.z=0;scene.updateMatrixWorld(true);
 }
 if(name==='semirig'){
  const t=node('Trailer');
  for(const n of ['Wheel_T1L','Wheel_T1R','Wheel_T2L','Wheel_T2R','Bed','Tailgate'])assert(node(n)?.parent===t);
  const before=bed.getWorldPosition(new Vector3());
  t.rotation.y=Math.PI/10;scene.updateMatrixWorld(true);
  assert(before.distanceTo(bed.getWorldPosition(new Vector3()))>.8);
  t.rotation.y=0;scene.updateMatrixWorld(true);
 }
 stats.push({name,triangles:tris,wheels:count,bytes:bytes.length});
}
console.table(stats);
