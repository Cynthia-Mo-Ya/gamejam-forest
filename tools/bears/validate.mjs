/**
 * Run node tools/bears/validate.mjs [--frames] against the exported files.
 * Three.js runs the clips and CPU skinning in Node, without a renderer.
 * Albedo sampling uses the same local sharp install as variants.mjs, when present.
 */
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {AnimationMixer, LoopOnce, Quaternion, Texture, Vector3} from '../../play/vendor/three.module.min.js';
import {GLTFLoader} from '../../play/vendor/GLTFLoader.js';
import {coats} from '../../play/bear-palette.mjs';

const root=new URL('../../assets/bears/',import.meta.url);
const require=createRequire(new URL('../../.work/bears/variants-deps/package.json',import.meta.url));
let sharp;
try { sharp=require('sharp'); } catch (e) {
  if(e.code!=='MODULE_NOT_FOUND') throw e;
  console.warn('No sharp. Checking embedded JPEG structure and uniqueness only. See variants.mjs for installation.');
}
const clips=['Idle','RearUp','Run','Stagger','Swipe'];
const pawNames=['FrontPaw_L','FrontPaw_R','HindPaw_L','HindPaw_R'];
const mm=m=>Math.round(m*10000)/10||0;
const median=a=>a.slice().sort((x,y)=>x-y)[Math.floor(a.length/2)];
const issues=[];
function check(test,reason){ if(!test) issues.push(reason); }

async function read(kind) {
  const raw=readFileSync(new URL(kind+'.glb',root));
  assert.equal(raw.readUInt32LE(8),raw.length);
  const doc=JSON.parse(raw.toString('utf8',20,20+raw.readUInt32LE(12)));
  assert.equal(doc.buffers.length,1);
  assert.equal(doc.images.length,1);
  assert.equal(doc.textures.length,1);
  assert.equal(doc.materials.length,1);
  assert.equal(doc.materials[0].pbrMetallicRoughness.baseColorTexture.index,0);
  assert.equal(doc.textures[0].source,0);
  assert.equal(doc.images[0].mimeType,'image/jpeg');
  assert(!doc.images[0].uri && !doc.buffers[0].uri,'External asset reference');
  const albedo=doc.images[0].bufferView;
  const loader=new GLTFLoader().register(parser=>({
    name:'ValidationPlaceholder',
    async loadTexture() {
      // No DOM/ImageBitmap or URL fetch. Check the actual embedded texture below.
      return new Texture();
    }
  }));
  const {scene,animations,parser}=await loader.parseAsync(raw.buffer.slice(raw.byteOffset,raw.byteOffset+raw.byteLength),'');
  // Keep the original payload separate from GLTFLoader's in-memory accessors.
  // GLTFLoader can normalize skin weights in place while creating the mesh.
  const bin=28+raw.readUInt32LE(12);
  const views=doc.bufferViews.map(({byteOffset=0,byteLength})=>raw.subarray(bin+byteOffset,bin+byteOffset+byteLength));
  const jpg=views[albedo];
  assert.equal(jpg.readUInt16BE(0),0xffd8);
  assert.equal(jpg.readUInt16BE(jpg.length-2),0xffd9);
  const sof=jpg.indexOf(Buffer.from([255,192,0,17]));
  const start=sof>=0?sof:jpg.indexOf(Buffer.from([255,194,0,17]));
  assert(start>=0,'Expected an RGB JPEG');
  const height=jpg.readUInt16BE(start+5),width=jpg.readUInt16BE(start+7);
  assert(width>0&&height>0);
  const skins=[];
  scene.traverse(o=>{if(o.isSkinnedMesh)skins.push(o)});
  assert.equal(skins.length,1);
  const mesh=skins[0];
  assert(mesh.material.map?.isTexture && mesh.geometry.hasAttribute('uv'));
  assert.deepEqual(animations.map(c=>c.name).sort(),clips);
  assert(animations.every(a=>a.validate()&&a.duration>0),'Invalid animation keys');
  // Compare the whole glTF graph and each original binary view, ignoring only
  // the image size, its payload, and offsets shifted by that change.
  const shape=structuredClone(doc);
  delete shape.buffers[0].byteLength;
  for(const v of shape.bufferViews) delete v.byteOffset;
  delete shape.bufferViews[albedo].byteLength;
  views[albedo]=null;
  let rgb;
  if(sharp){
    const data=await sharp(jpg).raw().toBuffer();
    assert.equal(data.length,width*height*3);
    const {position,uv}=mesh.geometry.attributes;
    const sum=[0,0,0];
    let total=0;
    // Mean coat color on the shoulders, sampled through the actual mesh UVs.
    for(let i=0;i<position.count;i++) {
      if(position.getY(i)<1.55||position.getX(i)<0||position.getX(i)>1) continue;
      const x=Math.min(width-1,Math.floor(uv.getX(i)*width));
      const y=Math.min(height-1,Math.floor(uv.getY(i)*height));
      for(let j=0;j<3;j++)sum[j]+=data[3*(y*width+x)+j];
      total++;
    }
    assert(total>0);
    rgb=sum.map(c=>Math.round(c/total));
    const [r,g,b]=rgb;
    const match={ranger:r>g&&g>b&&r<155, heavy:r<90&&Math.abs(r-b)<25,
      brush:r>155&&g>85&&g>b,river:b>g&&g>r&&b>110};
    assert(match[kind],kind+' unexpected coat '+rgb);
  }
  console.log(kind,raw.length+' B',width+'x'+height+' JPEG',rgb?'shoulder RGB '+rgb:'');
  return {shape,views,jpg,width,height,scene,mesh,animations,parser};
}

async function skinCheck({parser,mesh,views}) {
  const {position}=mesh.geometry.attributes;
  const {bones}=mesh.skeleton;
  const attrs=parser.json.meshes[0].primitives[0].attributes;
  // GLTFLoader normalizes weights on import, so also read the exported accessor.
  const w=parser.json.accessors[attrs.WEIGHTS_0];
  assert(w.componentType===5126&&w.type==='VEC4'&&!w.sparse,'Expected a dense VEC4 float weight accessor');
  const raw=views[w.bufferView];
  const stride=parser.json.bufferViews[w.bufferView].byteStride??16;
  const j=await parser.getDependency('accessor',attrs.JOINTS_0);
  assert(j.itemSize===4&&w.count===position.count&&j.count===position.count);
  assert(mesh.skeleton.boneInverses.length===bones.length && bones.every(b=>b.isBone));
  let maxError=0;
  for(let i=0;i<w.count;i++){
    let sum=0;
    for(let k=0;k<4;k++){
      const q=raw.readFloatLE((w.byteOffset??0)+i*stride+k*4),idx=j.getComponent(i,k);
      assert(Number.isInteger(idx)&&idx>=0&&idx<bones.length&&q>=0&&q<=1,'Invalid influence at '+i);
      sum+=q;
    }
    maxError=Math.max(maxError,Math.abs(1-sum));
  }
  assert(maxError<1e-5,'Weights are not normalized');
  console.log(bones.length,'bones,',position.count,'vertices, max weight error',maxError);
}

function measure({scene,mesh},clip) {
  const {position}=mesh.geometry.attributes;
  const feet=pawNames.map(name=>({name,bone:mesh.skeleton.getBoneByName(name),sole:[],series:[]}));
  // Partition only the four low paw regions in rest space. Track the same
  // vertices after skinning, including the tips of the claws during toe-off.
  for(let i=0;i<position.count;i++) if(position.getY(i)<.25){
    feet[(position.getX(i)<0?2:0)+(position.getZ(i)>0?1:0)].sole.push(i);
  }
  scene.updateMatrixWorld(true);
  for(const f of feet){
    assert(f.bone&&f.sole.length>0);
    f.rest=f.bone.getWorldQuaternion(new Quaternion()).invert();
  }
  const mixer=new AnimationMixer(scene),action=mixer.clipAction(clip);
  action.setLoop(LoopOnce,1);action.clampWhenFinished=true;action.play();
  // Check 60 fps keys, plus half-frame samples on the short run cycle.
  const run=clip.name==='Run',sub=run?4:2,n=Math.round(clip.duration*30)*sub,dt=clip.duration/n;
  const p=new Vector3(),q=new Quaternion(),up=new Vector3();
  const head=mesh.skeleton.getBoneByName('Head');
  let headMax=-Infinity,headMin=Infinity, supportMax=-Infinity,stepMax=0;
  for(let i=0;i<=n;i++){
    mixer.setTime(clip.duration*i/n);
    scene.updateMatrixWorld(true);
    mesh.skeleton.update();
    const h=head.getWorldPosition(p).y;
    headMax=Math.max(h,headMax);headMin=Math.min(h,headMin);
    let support=Infinity;
    for(const f of feet){
      let min=Infinity;
      for(const id of f.sole) min=Math.min(min,mesh.getVertexPosition(id,p).applyMatrix4(mesh.matrixWorld).y);
      const rot=f.bone.getWorldQuaternion(q).multiply(f.rest);
      const normalY=up.set(0,1,0).applyQuaternion(rot).y;
      const tilt=Math.acos(Math.min(1,Math.max(-1,normalY)))*180/Math.PI;
      const ankle=f.bone.getWorldPosition(new Vector3());
      assert(Number.isFinite(min+tilt+ankle.length()),clip.name+' invalid pose');
      if(i)stepMax=Math.max(stepMax,ankle.distanceTo(f.series[i-1].ankle)/(dt*30));
      support=Math.min(support,min);
      f.series.push({min,ankle,tilt});
    }
    supportMax=Math.max(supportMax,support);
    if(process.argv.includes('--frames')&&i%(sub/2)===0) console.log(' ',clip.name,i*2/sub,'sole mm',feet.map(f=>mm(f.series[i].min)));
  }
  mixer.stopAllAction();
  console.log(clip.name,n+1,'samples, head height m',headMin.toFixed(3),headMax.toFixed(3),'maximum unsupported gap mm',mm(supportMax),'max ankle travel mm/30fps',mm(stepMax));
  check(supportMax<(run ? .07 : .015),clip.name+' unsupported gap '+mm(supportMax)+' mm');
  check(stepMax<.35,clip.name+' sudden ankle movement '+mm(stepMax)+' mm at 30 fps');
  if(clip.name==='RearUp'||clip.name==='Swipe')check(headMax-headMin>.6,clip.name+' did not rise');
  for(const [j,f] of feet.entries()) {
    const a=f.series;
    const label=clip.name+' '+f.name;
    const heights=a.map(k=>k.min),min=Math.min(...heights),max=Math.max(...heights);
    const tilt=Math.max(...a.map(k=>k.tilt));
    const drift=Math.max(...a.map(k=>Math.hypot(k.ankle.x-a[0].ankle.x,k.ankle.z-a[0].ankle.z)));
    const planted=!run&&(j>=2||clip.name==='Idle'||clip.name==='Stagger');
    let details='';
    if(planted){
      details='drift '+mm(drift)+' mm';
      check(drift<.02&&max<.015,label+' plant drift '+mm(drift)+' mm, sole '+mm(max)+' mm');
    }
    if(run||planted) check(tilt<70,label+' excessive paw tilt '+tilt.toFixed(1)+'°');
    check(min>-.02,label+' ground penetration '+mm(min)+' mm');
    if(run){
      const speeds=[];
      for(let i=1;i<=n;i++) if(a[i].min<.008&&a[i-1].min<.008)
        speeds.push((a[i-1].ankle.x-a[i].ankle.x)/dt);
      const seam=a[0].ankle.distanceTo(a[n].ankle);
      details='stance '+(median(speeds)??0).toFixed(2)+' m/s, loop gap '+mm(seam)+' mm';
      check(min<.01 && max>.04 && seam<.01 && speeds.length>0,label+' missing plant, swing, or loop closure');
    }
    console.log(' ',f.name,'sole min/max mm',mm(min),mm(max),'peak tilt',tilt.toFixed(1)+'°',details);
  }
}
let first;
const jpgs=[];
for (const key of Object.keys(coats)){
  const file=await read(key);
  assert(!jpgs.some(b=>b.equals(file.jpg)),'Repeated albedo '+key);
  jpgs.push(file.jpg);
  if(!first)first=file;
  else{
    assert.deepEqual(file.shape,first.shape,key+' rig, mesh, or animation layout mismatch');
    assert(file.width===first.width&&file.height===first.height);
    assert(file.views.every((v,i)=>!v||v.equals(first.views[i])),key+' binary geometry, weights, or animation mismatch');
  }
}
await skinCheck(first);
for (const c of first.animations)measure(first,c);
if(issues.length){console.error(issues.join('\n'));process.exitCode=1;}
else console.log('PASS: all four exports share one verified rig and motion set.');
