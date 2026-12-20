import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../play/vendor/three.module.min.js';
import {paintItem,paintOptions} from './color.js';
import {blank,parseScene,transform,duplicateItem,deleteItem,setScene,storeMove} from './project.js';
import {registerColors,colorPeers} from './original-color.js';

const red={tint:'#ff0000',mix:100},blue={tint:'#0000ff',mix:100};
function tree(){
  const object=new T.Group(),near=new T.Group();
  const geometry=new T.BufferGeometry();
  const material=new T.MeshLambertMaterial({vertexColors:true});
  geometry.setAttribute('color',new T.Float32BufferAttribute([0,1,0,0,1,0,0,1,0],3));
  near.visible=false;
  near.add(new T.Mesh(geometry,material),new T.Mesh(geometry,material));
  object.add(near);object.userData.near=near;
  return {id:'tree-001',category:'树木',object};
}
const first=mesh=>Array.from(mesh.geometry.attributes.color.array.slice(0,3));
test('linked color uses the original pigment and the selected part, not current appearance',()=>{
  const a=tree(),b=tree(),c=tree();
  b.id='tree-002';c.id='tree-003';
  const leaves=item=>item.object.userData.near.children[1];
  for(const [item,rgb] of [[a,[0,.8,.2]],[b,[0,.4,.1]],[c,[.2,.8,0]]]){
    leaves(item).geometry=leaves(item).geometry.clone();
    leaves(item).geometry.setAttribute('color',new T.Float32BufferAttribute(rgb,3));
    registerColors(item);
  }
  const items=new Map([a,b,c].map(o=>[o.id,o]));
  paintItem(a,{leaves:red});paintItem(c,{leaves:red});
  assert.deepEqual(colorPeers(items,a,'leaves'),[a,b]);
  assert.deepEqual(colorPeers(items,a,'all'),[a,b]);
  assert.deepEqual(colorPeers(items,a,'bark'),[a,b,c]);
});
test('a moved duplicate survives deletion of its source, save, compare and restore',()=>{
  const source=tree();
  source.base=transform(source.object);
  registerColors(source);
  const sources=new Map([[source.id,source]]);
  const app={sources,items:new Map(sources),data:blank(),scene:new T.Scene(),vp:{select(){},invalidate(){}},lighting:{apply(){}}};
  app.scene.add(source.object);
  app.data.paint[source.id]={leaves:red};
  paintItem(source,app.data.paint[source.id]);
  const copy=duplicateItem(app,source);
  assert.notEqual(app.data.paint[copy.id].leaves,app.data.paint[source.id].leaves);
  assert.equal(copy.object.userData.near.visible,true);
  assert.equal(colorPeers(app.items,source,'leaves').length,2);
  copy.object.position.x=15;storeMove(app,copy);
  deleteItem(app,source);
  assert.equal(source.object.visible,false);
  const restored=parseScene(JSON.parse(JSON.stringify(app.data)),sources);
  setScene(app,blank());
  assert.equal(source.object.visible,true);
  assert.equal(app.items.has(copy.id),false);
  setScene(app,restored);
  assert.equal(app.items.has(source.id),false);
  assert.equal(app.items.get(copy.id).object.position.x,15);
  assert.equal(app.data.paint[copy.id].leaves.tint,red.tint);
  const second=duplicateItem(app,app.items.get(copy.id));
  assert.equal(second.sourceId,source.id);
  deleteItem(app,app.items.get(copy.id));
  assert.equal(app.items.size,1);
  assert.doesNotThrow(()=>parseScene(app.data,sources));
  assert.throws(()=>parseScene({...app.data,copies:[{...app.data.copies[0],source:'copy-1'}]},sources));
  assert.throws(()=>parseScene({...app.data,deleted:['unknown']},sources));
});
test('tree tint is isolated, reversible, and starts from the original each time',()=>{
  const item=tree(),near=item.object.userData.near;
  const [bark,leaves]=near.children;
  const shared=leaves.geometry,material=leaves.material;
  assert.deepEqual(Object.keys(paintOptions(item)),['all','leaves','bark']);
  paintItem(item,{leaves:red});
  assert(near.visible);
  assert.deepEqual(first(leaves),[1,0,0]);
  assert.deepEqual(first(bark),[0,1,0]);
  paintItem(item,{leaves:{...blue,mix:50}});
  assert.deepEqual(first(leaves),[0,.5,.5]);
  paintItem(item,{all:blue,leaves:red});
  assert.deepEqual(first(bark),[0,0,1]);
  assert.deepEqual(first(leaves),[1,0,0]);
  paintItem(item);
  assert.equal(near.visible,false);
  for(const mesh of [bark,leaves]){
    assert.equal(mesh.geometry,shared);
    assert.equal(mesh.material,material);
    assert.deepEqual(first(mesh),[0,1,0]);
  }
});
test('plain material changes stay on the selected object',()=>{
  const shared=new T.MeshStandardMaterial({color:0xff8000});
  const mesh=new T.Mesh(new T.BoxGeometry(),shared);
  const item={id:'doudou',category:'角色',object:mesh};
  paintItem(item,{all:blue});
  assert.equal(mesh.material.color.getHex(),0x0000ff);
  assert.equal(shared.color.getHex(),0xff8000);
  paintItem(item,{all:{...red,mix:0}});
  assert.equal(mesh.material,shared);
});
test('round-trip color data, accept old saves and reject invalid tints or slots',()=>{
  const item=tree(),items=new Map([[item.id,item]]);
  const data=blank();
  delete data.paint;
  assert.deepEqual(parseScene(data,items).paint,{});
  data.paint={[item.id]:{bark:blue,leaves:red}};
  assert.deepEqual(parseScene(JSON.parse(JSON.stringify(data)),items).paint,data.paint);
  for(const values of [{roof:red},{bark:{...red,mix:-1}},{bark:{...red,mix:101}},{all:{...red,tint:'invalid'}},{constructor:red}]){
    data.paint[item.id]=values;
    assert.throws(()=>parseScene(data,items));
  }
});
