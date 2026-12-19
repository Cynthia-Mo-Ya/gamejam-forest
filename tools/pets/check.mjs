// Validate the actual glTF clips through the game's Three.js runtime, in metres.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {AnimationMixer, LoopOnce, Texture, Vector3} from '../../play/vendor/three.module.min.js';
import {GLTFLoader} from '../../play/vendor/GLTFLoader.js';

const root=new URL('../../assets/pets/',import.meta.url);
const config=JSON.parse(readFileSync(new URL('actions.json',root)));
const radius=config.trunkRadius;
const fixed=x=>+x.toFixed(5);
const deviations=[];
for(const [key,d] of Object.entries(config.pets)){
 const bytes=readFileSync(new URL(key+'.glb',root));
 assert.equal(bytes.toString('ascii',0,4),'glTF');
 assert.equal(bytes.readUInt32LE(8),bytes.length);
 const doc=JSON.parse(bytes.toString('utf8',20,20+bytes.readUInt32LE(12)));
 assert(doc.images.length&&[...doc.images,...doc.buffers].every(x=>!x.uri));
 const {scene,animations}=await new GLTFLoader().register(()=>({
   name:'NoDOM',async loadTexture(){ return new Texture() }
 })).parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.length),'');
 assert.deepEqual(animations.map(x=>x.name).sort(),['Idle','Work']);
 const skins=[], bones=new Set();
 scene.traverse(o=>{
    if(!o.isMesh)return;
    assert(o.isSkinnedMesh);
    skins.push(o);o.skeleton.bones.forEach(b=>bones.add(b));
    const {skinWeight:w,skinIndex:j,position:p}=o.geometry.attributes;
    assert(w.count===p.count&&j.count===p.count&&w.itemSize===4);
    for(let i=0;i<w.count;i++){
       let sum=0;
       for(let k=0;k<4;k++){
         const a=w.getComponent(i,k);
         assert(a>=0&&a<=1&&j.getComponent(i,k)<o.skeleton.bones.length);
         sum+=a;
       }
       assert(Math.abs(sum-1)<.00001);
    }
 });
 assert(skins.length&&bones.size>=10);
 const nTris=skins.reduce((s,m)=>s+m.geometry.index.count/3,0);
 console.log(key,bones.size,'joints',nTris,'triangles');
 const maxDiff=(a,b)=>a.reduce((m,x,i)=>Math.max(m,Math.abs(x-b[i])),0);
 let start;
 for(const clip of animations){
   assert(clip.validate()&&clip.duration>0);
   const mixer=new AnimationMixer(scene);
   const a=mixer.clipAction(clip).setLoop(LoopOnce,1);
   a.clampWhenFinished=true;a.play();
   const N=Math.round(60*clip.duration),p=new Vector3();
   const frames=[];
   let first,foot=Infinity,air=-Infinity,high=-Infinity,left=Infinity,right=-Infinity;
   for(let f=0;f<=N;f++){
     const t=f/N*clip.duration;
     mixer.setTime(t);scene.updateMatrixWorld(true);
     const row={t:fixed(t),reach:-Infinity,minY:Infinity};
     const ends=f===0||f===N?[]:null;
     for(const mesh of skins){
       for(let j=0;j<mesh.geometry.attributes.position.count;j++){
          mesh.getVertexPosition(j,p).applyMatrix4(mesh.matrixWorld);
          if(ends)ends.push(p.x,p.y,p.z);
          row.minY=Math.min(row.minY,p.y);
          high=Math.max(high,p.y); left=Math.min(left,p.z);right=Math.max(right,p.z);
          if(Math.abs(p.x)>=radius)continue;
          const reach=p.z+Math.sqrt(radius*radius-p.x*p.x)-radius;
          if(reach>row.reach){
            row.reach=reach;
            row.point=p.toArray().map(fixed);
          }
       }
     }
     assert(Number.isFinite(high+row.minY+row.reach));
     foot=Math.min(foot,row.minY);air=Math.max(air,row.minY);
     frames.push(row);
     if(f===0){
       first=ends;start??=first;
       if(maxDiff(start,first)>.001)deviations.push(key+' Idle/Work mismatch '+maxDiff(start,first));
     }else if(f===N)assert(maxDiff(first,ends)<.0001,key+' does not loop');
   }
   console.log(' ',clip.name,fixed(clip.duration),'ground, lift, high, z bounds',...[foot,air,high,left,right].map(fixed));
   if(foot<-.003)deviations.push(key+' below ground by '+(-foot));
   if(frames.some(o=>o.reach>d.surfaceZ+.008))deviations.push(key+' penetrates trunk by '+(Math.max(...frames.map(o=>o.reach))-d.surfaceZ));
   if(clip.name==='Work') {
     for(const mark of d.hits) {
       const row=frames[Math.round(mark.time*60)];
       const point=row.point,delta=fixed(row.reach-d.surfaceZ);
       console.log('   ',row.t,point,'depth',delta);
       if(Math.abs(delta)>.008)deviations.push(key+' contact depth '+delta);
       if(Math.hypot(point[0]-mark.x,point[1]-mark.y)>.035)deviations.push(key+' contact point off at '+row.t);
     }
     if(process.argv.includes('--frames'))for(const r of frames)if(r.reach>d.surfaceZ-.012)console.log('     ',r.t,fixed(r.reach),r.point);
   }
   mixer.stopAllAction();
 }
}
assert.equal(deviations.length,0,deviations.join('\n'));
console.log('All four exports passed');
