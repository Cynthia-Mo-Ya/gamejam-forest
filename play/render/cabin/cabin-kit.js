import {fixtures} from '../../../packages/gameplay/cabin-layout.ts';
import * as T from '../../vendor/three.module.min.js';
import {beveledBox} from '../beveled-box.ts';
import {woodAtlas} from '../town/building-atlas.ts';

const {PI}=Math;
// The floorboards in carpentry.js sit just below the walking surface.
// Extend feet to the boards while keeping landing heights in local metres.
export const floor=.249-(.29+.012);
export const wood={oak:0xc87b41,edge:0x8c4e2d,walnut:0x67351f,honey:0xe4a25d};
const finishes=new Map();
function finish(color,roughness,metalness=0,map=null){
  const key=[color,roughness,metalness,map?.id].join('/');
  if(!finishes.has(key))finishes.set(key,new T.MeshStandardMaterial({color,roughness,metalness,map}));
  return finishes.get(key);
}
export const mat=color=>finish(color,.81);
export const metal=color=>finish(color,.36,.19);

export function group(parent,name,x=0,y=0,z=0){
  const g=new T.Group();
  g.name=name;g.position.set(x,y,z);parent.add(g);
  return g;
}
export function fixture(parent,key){
  const [x,z,,,,yaw=0]=fixtures[key];
  const g=group(parent,'Cabin'+key,x,0,z);
  g.rotation.y=yaw;
  return g;
}
export function mesh(parent,geometry,material,x=0,y=0,z=0){
  const o=new T.Mesh(geometry,material.isMaterial?material:mat(material));
  o.position.set(x,y,z);o.castShadow=o.receiveShadow=true;
  parent.add(o);return o;
}
export function box(g,m,x,y,z,w,h,d,r=.012){
  const geometry=r?beveledBox(w,h,d,r):new T.BoxGeometry(w,h,d);
  return mesh(g,geometry,m,x,y,z);
}
export function oval(g,m,x,y,z,w,h=w,d=w){
  const small=Math.max(w,h,d)<.07;
  const o=mesh(g,new T.SphereGeometry(1,small?8:14,small?5:9),m,x,y,z);
  o.scale.set(w,h,d);return o;
}
export function rod(g,m,a,b,r){
  const p=new T.Vector3(...a),q=new T.Vector3(...b),axis=q.clone().sub(p);
  const o=mesh(g,new T.CylinderGeometry(r,r,axis.length(),r<.02?7:10),m,...p.lerp(q,.5));
  o.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),axis.normalize());return o;
}
export function lathe(g,m,x,y,z,profile,segments=16){
  return mesh(g,new T.LatheGeometry(profile.map(([r,h])=>new T.Vector2(r,h)),segments),m,x,y,z);
}

// Select a plank by position. Orient the long grain along the rail or stile
// and leave a gutter so that the neighbouring plank doesn't bleed through.
export function board(g,color,x,y,z,w,h,d,r=.014){
  const map=typeof document==='undefined'?null:woodAtlas();
  const o=box(g,finish(color,.81,0,map),x,y,z,w,h,d,r);
  const {uv,normal}=o.geometry.attributes;
  const row=Math.abs(Math.round(47*x+29*y+19*z))%4;
  for(let i=0;i<uv.count;i++){
    let u=uv.getX(i),v=uv.getY(i);
    const span=Math.abs(normal.getX(i))>.5?d:w;
    if((Math.abs(normal.getY(i))>.5?d:h)>span)[u,v]=[v,u];
    uv.setXY(i,.015+.97*u,1-(row*128+4+v*120)/1024);
  }
  return o;
}
export function printedMap(w,h,draw){
  if(typeof document==='undefined')return null;
  const canvas=document.createElement('canvas');
  canvas.width=w;canvas.height=h;
  draw(canvas.getContext('2d'));
  const map=new T.CanvasTexture(canvas);
  map.colorSpace=T.SRGBColorSpace;map.anisotropy=4;
  return map;
}
export function print(w,h,draw){
  const map=printedMap(w,h,draw);
  return new T.MeshStandardMaterial({map,roughness:.93,side:T.DoubleSide});
}

let shade;
export function contact(parent,x,y,z,w,d,opacity=.65){
  if(typeof document==='undefined')return;
  shade??=printedMap(64,64,c=>{
    const fade=c.createRadialGradient(32,32,0,32,32,32);
    fade.addColorStop(0,'#1c0e09');fade.addColorStop(.43,'#1c0e09c6');fade.addColorStop(1,'#1c0e0900');
    c.fillStyle=fade;c.fillRect(0,0,64,64);
  });
  const m=new T.MeshStandardMaterial({map:shade,transparent:true,opacity,depthWrite:false});
  const o=mesh(parent,new T.PlaneGeometry(w,d),m,x,y,z);
  o.rotation.x=-PI/2;o.castShadow=false;
}

// A turned ceramic lamp with a pleated silk shade and pull chain.
const brass=metal(0xffc16b),rim=metal(0xaa562c);
const light=new T.MeshStandardMaterial({color:0xffedb6,emissive:0xffb343,emissiveIntensity:.81,side:T.DoubleSide});
export function lamp(g,x,y,z){
  const p=group(g,'CabinLamp',x,y,z);
  contact(p,0,.003,0,.55,.54);
  lathe(p,brass,0,0,0,[[.148,0],[.16,.018],[.159,.031],[.122,.051],[.11,.068],[0,.068]]);
  lathe(p,0xca4726,0,0,0,[[.087,.06],[.137,.105],[.144,.15],[.129,.201],[.058,.28],[.047,.329]]);
  lathe(p,brass,0,0,0,[[.048,.297],[.067,.319],[.069,.334],[.029,.357],[.023,.69],[0,.69]]);
  for(const h of [.139,.162])lathe(p,0xffd287,0,h,0,[[.145,0],[.144,.009]]);
  const shade=new T.CylinderGeometry(.145,.236,.29,48,1,true);
  const v=shade.attributes.position;
  for(let i=1;i<v.count;i++)if((i%49)%2)v.setXYZ(i,v.getX(i)*.93,v.getY(i),v.getZ(i)*.93);
  shade.computeVertexNormals();
  mesh(p,shade,light,0,.549,0).castShadow=false;
  for(const [h,r] of [[.405,.237],[.694,.15]]){
    lathe(p,rim,0,h,0,[[r-.026,-.011],[r,-.011],[r,.011],[r-.026,.011]],24);
    lathe(p,brass,0,h,0,[[r+.001,-.004],[r+.001,.004]],24);
  }
  mesh(p,new T.CylinderGeometry(.132,.132,.009,24),light,0,.689,0).castShadow=false;
  rod(p,brass,[0,.691,0],[0,.736,0],.02);
  oval(p,brass,0,.738,0,.036);
  rod(p,brass,[.149,.335,.023],[.149,.47,.023],.004);
  oval(p,brass,.149,.328,.023,.016,.024,.016);
}

// Bake only static furniture, one zone at a time for frustum culling. Keep
// the printed UVs and the warm bounce near both lamps in the same buffers.
// The poster and hinged fridge are assembled separately in cabin-props.js.
export function furnitureZone(parent,name,build){
  const source=new T.Group(),batches=new Map();
  build(source);
  source.updateMatrixWorld(true);
  source.traverse(part=>{
    if(!part.isMesh)return;
    const m=part.material,geo=part.geometry;
    const key=[m.type,m.map?.id,m.metalness,m.roughness,m.emissive?.getHex(),m.side,part.castShadow].join('/');
    if(!batches.has(key))batches.set(key,{parts:[],count:0,size:0});
    const b=batches.get(key);
    b.parts.push(part);
    b.count+=geo.attributes.position.count;
    b.size+=geo.index?.count??geo.attributes.position.count;
  });
  const zone=group(parent,name);
  const point=new T.Vector3(),n=new T.Vector3(),matrix=new T.Matrix3();
  for(const {parts,count,size} of batches.values()){
    const material=parts[0].material.clone();
    const pos=new Float32Array(count*3),normal=new Float32Array(count*3);
    const uv=material.map&&new Float32Array(count*2),stride=material.transparent?4:3;
    const tint=new Float32Array(count*stride);
    const indices=count>65535?new Uint32Array(size):new Uint16Array(size);
    let offset=0,next=0;
    for(const part of parts){
      const {attributes:a,index}=part.geometry,c=part.material.color;
      // Soften the dye before baking the lamp light, without changing shared materials.
      const grey=.2126*c.r+.7152*c.g+.0722*c.b;
      const dye=c.clone().lerp(new T.Color(grey,grey,grey),.22);
      matrix.getNormalMatrix(part.matrixWorld);
      for(let i=0;i<a.position.count;i++){
        const j=offset+i;
        point.fromBufferAttribute(a.position,i).applyMatrix4(part.matrixWorld).toArray(pos,3*j);
        n.fromBufferAttribute(a.normal,i).applyNormalMatrix(matrix).toArray(normal,3*j);
        if(uv){uv[2*j]=a.uv.getX(i);uv[2*j+1]=a.uv.getY(i)}
        // Gentle edge light on turned legs and bevels, occlusion at the floor.
        const {x,y,z}=point;
        const [lx,lz]=x<0?fixtures.Nightstand:fixtures.SideTable;
        const lamp=(x-lx)**2+(z-lz)**2+(y-(x<0?1.47:.81))**2;
        const warm=(x<0?.51:.17)/(.35+lamp);
        const light=(1.43+.27*n.y+.14*n.x-.11*n.z)*Math.min(1,.62+y*1.12);
        tint[stride*j]=dye.r*(light+warm);
        tint[stride*j+1]=dye.g*(light+.58*warm);
        tint[stride*j+2]=dye.b*(light+.26*warm);
        if(stride===4)tint[stride*j+3]=part.material.opacity;
      }
      for(let i=0;i<(index?.count??a.position.count);i++)indices[next++]=offset+(index?index.getX(i):i);
      offset+=a.position.count;
    }
    const geo=new T.BufferGeometry();
    geo.setAttribute('position',new T.BufferAttribute(pos,3));
    geo.setAttribute('normal',new T.BufferAttribute(normal,3));
    geo.setAttribute('color',new T.BufferAttribute(tint,stride));
    if(uv)geo.setAttribute('uv',new T.BufferAttribute(uv,2));
    geo.setIndex(new T.BufferAttribute(indices,1));
    material.vertexColors=true;material.color.setScalar(1);material.opacity=1;
    mesh(zone,geo,material).castShadow=parts[0].castShadow;
  }
  return zone;
}
