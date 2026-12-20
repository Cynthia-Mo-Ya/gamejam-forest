import * as T from '../play/vendor/three.module.min.js';
import {defaults} from './lighting.js';
import {paintItem,paintOptions} from './color.js';
import {cloneActor,releaseActor} from './duplicate.js';

export const format='timber-valley-scene-v1';
export const ranges={
  mix:[0,100,1,'%'],
  sunIntensity:[0,10,.01],azimuth:[0,360,.1,'°'],elevation:[2,89,.1,'°'],
  ambientIntensity:[0,4,.01],rimIntensity:[0,3,.01],exposure:[.1,3,.01],cloudOpacity:[0,1,.01],
  fogHeight:[-10,80,.5,'m'],fogFalloff:[0,.3,.005],fogDensity:[0,.05,.0005],
  shadowStrength:[0,1,.01],shadowBias:[-.002,.002,.00001],
  intensity:[0,2000,1],distance:[1,120,.1,'m'],angle:[5,85,.5,'°'],penumbra:[0,1,.01]
};
const {radToDeg,degToRad}=T.MathUtils;
export function transform(o){
  return {p:o.position.toArray(),r:[o.rotation.x,o.rotation.y,o.rotation.z].map(radToDeg),s:o.scale.toArray(),visible:o.visible};
}
function applyObject(o,v){
  o.position.fromArray(v.p);o.rotation.set(...v.r.map(degToRad));o.scale.fromArray(v.s);o.visible=v.visible;
  o.updateMatrixWorld(true);
}
function validate(test){if(!test)throw Error('文件格式或参数不正确，请打开本编辑器导出的场景 JSON。')}
const validColor=c=>typeof c==='string'&&/^#[0-9a-f]{6}$/i.test(c);
const inRange=(n,min,max)=>Number.isFinite(n)&&n>=min-1e-6&&n<=max+1e-6;
const vector=(v,min=-10000,max=10000)=>Array.isArray(v)&&v.length===3&&v.every(n=>inRange(n,min,max));
const pose=v=>v&&vector(v.p)&&vector(v.r,-36000,36000)&&vector(v.s,.001,100)&&typeof v.visible==='boolean';
export function checkCamera(v){
  return v&&vector(v.eye)&&vector(v.at)&&inRange(v.fov,15,100)&&Math.hypot(...v.eye.map((x,i)=>x-v.at[i]))>.001;
}
const lampBase={color:'#ffe1a3',intensity:85,distance:16,angle:36,penumbra:.45};
export function blank(){
  return {format,env:{...defaults},edits:{},paint:{},lamps:[],marks:[],copies:[],deleted:[]};
}
export function parseScene(data,items){
  validate(data?.format===format&&data.env&&data.edits&&Array.isArray(data.lamps)&&data.lamps.length<=12);
  const out=blank();
  for(const [key,def] of Object.entries(defaults)){
    const v=data.env[key];
    validate(typeof def==='number'?inRange(v,...ranges[key]):typeof def==='string'?validColor(v):typeof v==='boolean');
    out.env[key]=v;
  }
  // Resolve copies against immutable source IDs, even when the original is
  // absent from this document. No scene objects are mutated during import.
  const available=new Map(items);
  validate(Array.isArray(data.deleted??[])&&Array.isArray(data.copies??[]));
  for(const id of data.deleted??[]){
    validate(available.has(id)&&!available.get(id).lamp);
    available.delete(id);out.deleted.push(id);
  }
  for(const c of data.copies??[]){
    validate(pose(c)&&typeof c.id==='string'&&/^copy-[1-9]\d{0,8}$/.test(c.id)&&!available.has(c.id));
    const source=items.get(c.source);
    validate(source&&!source.lamp&&!source.sourceId);
    available.set(c.id,source);
    out.copies.push({id:c.id,source:c.source,p:c.p,r:c.r,s:c.s,visible:c.visible});
  }
  for(const [id,v] of Object.entries(data.edits)){
    validate(available.has(id)&&!available.get(id).lamp&&pose(v));
    out.edits[id]={p:v.p,r:v.r,s:v.s,visible:v.visible};
  }
  for(const [id,values] of Object.entries(data.paint??{})){
    const item=available.get(id);
    validate(item&&!item.lamp&&values&&typeof values==='object');
    const options=paintOptions(item);
    for(const [k,v] of Object.entries(values)){
      validate(Object.hasOwn(options,k)&&validColor(v?.tint)&&inRange(v.mix,0,100));
      (out.paint[id]??={})[k]={tint:v.tint.toLowerCase(),mix:v.mix};
    }
  }
  const ids=new Set();
  for(const l of data.lamps){
    validate(pose(l)&&typeof l.id==='string'&&/^lamp-\d{1,3}$/.test(l.id)&&!ids.has(l.id));
    ids.add(l.id);
    validate(['spot','point'].includes(l.kind)&&validColor(l.color));
    for(const k of ['intensity','distance','angle','penumbra'])validate(inRange(l[k],...ranges[k]));
    out.lamps.push({id:l.id,kind:l.kind,color:l.color,intensity:l.intensity,distance:l.distance,angle:l.angle,penumbra:l.penumbra,p:l.p,r:l.r,s:l.s,visible:l.visible});
  }
  if(data.marks){
    validate(Array.isArray(data.marks)&&data.marks.length<=16);
    for(const mark of data.marks){
      validate(checkCamera(mark)&&typeof mark.name==='string'&&mark.name.length<=32);
      const thumb=typeof mark.thumb==='string'&&mark.thumb.length<150000&&/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(mark.thumb)?mark.thumb:'';
      out.marks.push({name:mark.name,thumb,eye:mark.eye,at:mark.at,fov:mark.fov});
    }
  }
  if(checkCamera(data.camera))out.camera=data.camera;
  return out;
}

export function addLamp(app,kind){
  const lamps=app.data.lamps;
  if(lamps.length>=12)return null;
  let n=1;while(app.items.has('lamp-'+n))n++;
  const at=app.vp.target,cam=app.camera;
  const center=cam.position.clone().lerp(at,Math.min(.85,10/cam.position.distanceTo(at)));
  center.y=app.world.ground(center.x,center.z)+3;
  const spec={...lampBase,id:'lamp-'+n,kind,p:center.toArray(),r:[0,0,0],s:[1,1,1],visible:true};
  if(kind==='spot'){spec.intensity=265;spec.r[0]=15}
  lamps.push(spec);
  makeLamp(app,spec);return spec.id;
}
function makeLamp(app,v){
  const group=new T.Group(),spot=v.kind==='spot';
  const light=spot?new T.SpotLight():new T.PointLight();
  group.add(light);
  if(spot){light.target.position.set(0,-1,0);group.add(light.target)}
  const marker=new T.Group();
  const bulb=new T.Mesh(new T.SphereGeometry(.39,16,12),new T.MeshBasicMaterial({fog:false,toneMapped:false}));
  const ring=new T.Mesh(new T.TorusGeometry(.55,.046,6,24),new T.MeshBasicMaterial({color:0xffc357,fog:false,toneMapped:false}));
  marker.add(bulb,ring);
  if(spot){
    const guide=new T.LineSegments(new T.EdgesGeometry(new T.ConeGeometry(.56,.94,8,1,true)),new T.LineBasicMaterial({color:0xffc357,fog:false}));
    guide.position.y=-.67;marker.add(guide);
  }
  group.add(marker);
  const item={id:v.id,name:(spot?'聚光灯 ':'点光源 ')+v.id.slice(5),category:'自定义灯光',object:group,marker,light,lamp:v};
  app.items.set(v.id,item);app.scene.add(group);
  applyObject(group,v);item.base=transform(group);applyLight(item);
}
export function applyLight(item){
  const {lamp,light,marker}=item;
  light.color.set(lamp.color);light.intensity=lamp.intensity;light.distance=lamp.distance;
  if(lamp.kind==='spot'){light.angle=degToRad(lamp.angle);light.penumbra=lamp.penumbra}
  marker.children[0].material.color.copy(light.color);
}
function detachLamp(app,id){
  const item=app.items.get(id);
  if(!item?.lamp)return;
  item.object.removeFromParent();
  item.marker.traverse(o=>{o.geometry?.dispose();o.material?.dispose()});
  item.light.dispose();app.items.delete(id);
}
function unusedId(app,prefix){
  let n=1;
  while(app.items.has(prefix+n))n++;
  return prefix+n;
}
function makeCopy(app,spec){
  const source=app.sources.get(spec.source),colors=app.data.paint[source.id];
  let item;
  // A painted mesh may own a temporary geometry. Clone only the original
  // resources, then apply the two independent paint records.
  if(colors)paintItem(source);
  try{
    item=cloneActor(source,spec.id,source.name+' · 副本 '+spec.id.slice(5),app.scene);
  }finally{
    if(colors)paintItem(source,colors);
  }
  item.originalKeys=source.originalKeys;
  applyObject(item.object,spec);
  item.base=transform(item.object);
  app.items.set(item.id,item);
  return item;
}
export function duplicateItem(app,item,offset){
  const pose=transform(item.object);
  pose.visible=true;
  if(offset)pose.p=offset.toArray();
  if(item.lamp){
    if(app.data.lamps.length>=12)return null;
    const spec={...item.lamp,...pose,id:unusedId(app,'lamp-')};
    app.data.lamps.push(spec);makeLamp(app,spec);
    return app.items.get(spec.id);
  }
  const spec={id:unusedId(app,'copy-'),source:item.sourceId||item.id,...pose};
  const copy=makeCopy(app,spec);
  app.data.copies.push(spec);
  if(app.data.paint[item.id]){
    const values=structuredClone(app.data.paint[item.id]);
    app.data.paint[copy.id]=values;
    paintItem(copy,values);
  }
  return copy;
}
export function deleteItem(app,item){
  const {id}=item;
  app.vp.select(null);
  if(item.lamp){
    detachLamp(app,id);
    app.data.lamps=app.data.lamps.filter(v=>v.id!==id);
  }else if(item.sourceId){
    releaseActor(item);
    app.data.copies=app.data.copies.filter(v=>v.id!==id);
  }else{
    if(app.data.paint[id])paintItem(item);
    applyObject(item.object,item.base);
    item.object.visible=false;
    app.data.deleted.push(id);
  }
  delete app.data.edits[id];delete app.data.paint[id];app.items.delete(id);
  app.vp.invalidate();
}
export function setScene(app,data){
  app.vp.select(null);
  const old=app.data,previous=app.items,removed=new Set(data.deleted);
  for(const lamp of old.lamps)detachLamp(app,lamp.id);
  const pendingCopies=new Map(data.copies.map(c=>[c.id,c]));
  const retained=new Set();
  for(const c of old.copies){
    if(JSON.stringify(c)===JSON.stringify(pendingCopies.get(c.id)))retained.add(c.id);
    else releaseActor(previous.get(c.id));
  }
  app.items=new Map();
  for(const [id,item] of app.sources){
    if(!previous.has(id)||old.edits[id])applyObject(item.object,item.base);
    if(removed.has(id))item.object.visible=false;
    else app.items.set(id,item);
    if(JSON.stringify(old.paint[id])!==JSON.stringify(data.paint[id]))paintItem(item,data.paint[id]);
  }
  app.data=data;
  for(const spec of data.copies){
    const id=spec.id;
    const item=retained.has(id)?previous.get(id):makeCopy(app,spec);
    app.items.set(id,item);
    if(retained.has(id)&&old.edits[id])applyObject(item.object,item.base);
    if(!retained.has(id)?data.paint[id]:JSON.stringify(old.paint[id])!==JSON.stringify(data.paint[id]))
      paintItem(item,data.paint[id]);
  }
  for(const [id,v] of Object.entries(data.edits))applyObject(app.items.get(id).object,v);
  for(const lamp of data.lamps)makeLamp(app,lamp);
  app.lighting.apply(data.env);app.vp.invalidate();
}
export function storeMove(app,item){
  const v=transform(item.object);
  if(item.lamp)Object.assign(item.lamp,v);
  else if(JSON.stringify(v)===JSON.stringify(item.base))delete app.data.edits[item.id];
  else app.data.edits[item.id]=v;
  app.vp.invalidate();
}
export function restoreItem(app,item){
  applyObject(item.object,item.base);
  if(item.lamp){Object.assign(item.lamp,lampBase);applyLight(item)}
  storeMove(app,item);
}
