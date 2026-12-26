import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdtempSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {gunzipSync} from 'node:zlib';
import {GLTFLoader} from './vendor/GLTFLoader.js';
import {vehiclePalette} from '../tools/vehicle-partitions.mjs';
import {vehicleFiles} from './data/vehicle-assets.ts';
import {vehicleModel} from './render/vehicle-models.js';
import {restoreScene} from './data/restore-scene.ts';
import {sceneFormat} from '../packages/core/scene-format.ts';

test('实包还原保留五款载具的全部配色分区，只量化法线和蒙皮权重',async t=>{
  const stage=mkdtempSync(join(tmpdir(),'forest-scene-'));
  t.after(()=>rmSync(stage,{recursive:true,force:true}));
  execFileSync(process.execPath,['tools/pack-scene.mjs',stage],{cwd:new URL('../',import.meta.url)});
  const scene=JSON.parse(readFileSync(join(stage,'scene.json')));
  const bytes=gunzipSync(readFileSync(join(stage,'geometry.bin')));
  assert.equal(scene.format,sceneFormat);
  const attributes=scene.geometries.map(g=>g.attributes);
  assert.ok(attributes.some(({normal:a})=>a?.[2]==='i'&&a[3]===3&&a[4]));
  const weights=attributes.map(a=>a.skinWeight).filter(Boolean);
  assert.ok(weights.length);
  for(const [offset,length,type,size,normalized] of weights){
    assert.deepEqual([type,size,normalized],['b',4,true]);
    for(let i=offset;i<offset+length;i+=4){
      const sum=bytes[i]+bytes[i+1]+bytes[i+2]+bytes[i+3];
      assert.ok(sum===255||sum===0);
    }
  }
  // Texture decoding is independent of the vertex attributes under test.
  const previous=globalThis.Image;
  t.after(()=>{if(previous)globalThis.Image=previous;else delete globalThis.Image});
  globalThis.Image=class {set src(url){this.onload()}};
  const {vehicles}=await restoreScene({},scene,bytes);
  assert.deepEqual(Object.values(vehicleFiles),['board','scooter','trike','truck','semirig']);
  for(const [key,name] of Object.entries(vehicleFiles)){
    const id=Number(key);
    const file=readFileSync(new URL('../assets/vehicles/'+name+'.glb',import.meta.url));
    const raw=await new GLTFLoader().parseAsync(file.buffer.slice(file.byteOffset,file.byteOffset+file.length),'');
    const parts=models=>vehiclePalette(id===1?'skate':'ride-'+id,vehicleModel(models,id));
    const expected=parts({[id]:raw.scene});
    assert.ok(Object.keys(expected).length>1,name);
    assert.deepEqual(parts(vehicles),expected,name);
  }
});
