import {effects} from '../../gpu/effects.js';
import * as T from '../../vendor/three.module.min.js';
import {releaseClone} from '../release-view.js';
import {stumpHeight} from '../../../packages/gameplay/harvest.ts';
import {barkTexture} from './needles.js';

const {sin,cos,PI}=Math, tau=PI*2;
const surfaces=new Map();
const colors={
  birch:['#f1dfbd','#ffdc91','#d58d4a','#8a5427'],
  pine:['#925736','#ffcf81','#ce7438','#753e20'],
  oak:['#985732','#eec383','#aa612f','#643519'],
  maple:['#92492a','#f3b668','#ad4e2b','#532615']
};
function noise(seed){
  return ()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296);
}

// Different grain for each species: eccentric growth, uneven latewood bands,
// radial checks and a pale sapwood margin just inside the bark.
function crosscut(kind) {
  if(surfaces.has(kind))return surfaces.get(kind);
  const [,edge,heart,late]=colors[kind];
  if(typeof document==='undefined')return new T.MeshLambertMaterial({color:edge,vertexColors:true});
  const canvas=document.createElement('canvas');canvas.width=canvas.height=768;
  const c=canvas.getContext('2d'),rand=noise(kind.charCodeAt(0)*15+9);
  const grain=c.createRadialGradient(375,402,20,384,384,378);
  grain.addColorStop(0,heart);grain.addColorStop(.64,heart);
  grain.addColorStop(.81,edge);grain.addColorStop(1,edge);
  c.fillStyle=grain;c.fillRect(0,0,768,768);
  const ring=(r,a)=>{
    const rad=r*(1+.05*sin(2*a+r*.004)+.037*cos(5*a+.4)+.015*cos(8*a+r*.014))
      +1.4*sin(a*13+r*.019)+.68*cos(a*21);
    return [384+rad*cos(a)-23*(1-r/374),384+rad*sin(a)+16*(1-r/374)];
  };
  function line(pts,width,tint,alpha){
    c.beginPath();c.moveTo(...pts[0]);
    for(let i=1;i<pts.length;i++)c.lineTo(...pts[i]);
    c.lineWidth=width;c.strokeStyle=tint;c.globalAlpha=alpha;c.stroke();
  }
  for(let r=13;r<415;r+=18+rand()*23){
    const pts=Array.from({length:201},(_,i)=>ring(r,tau*i/200));
    line(pts,11+rand()*7,edge,.48);
    line(pts,4+rand()*4.3,late,.30+rand()*.38);
    const a=rand()*tau;
    line(Array.from({length:47},(_,i)=>ring(r+4,a+i*.028)),1.8,'#fff1be',.47);
  }
  for(let i=0;i<320;i++){
    const a=tau*rand(),r=6+350*rand(),end=r+2+rand()*29;
    line([ring(r,a),ring(end,a)],1,rand()>.42?late:'#fff5ce',rand()*.18);
  }
  for(let i=0;i<5;i++){
    const a=(i+rand()*.7)*tau/5,jag=()=>rand()*.038-.019;
    const len=i===0?245:40+rand()*100;
    const pts=Array.from({length:10},(_,j)=>ring(412-len*j/9,a+jag()+j*.006));
    for(let j=1;j<pts.length;j++){
      const seg=pts.slice(j-1,j+1);
      line(seg,11-j,late,.84);
      line(seg,Math.max(.7,6-.58*j),'#3b1c11',.86);
    }
    line([pts[5],ring(388-len*.6,a-.038),ring(367-len*.66,a-.12)],2.5,late,.89);
  }
  for(let j=0;j<300;j++){
    const x=rand()*768,y=rand()*768;
    line([[x,y],[x+rand()*88,y+5]],rand()*1.8,'#fff8df',.13);
  }
  const map=new T.CanvasTexture(canvas);map.colorSpace=T.SRGBColorSpace;map.anisotropy=4;
  const mat=new T.MeshStandardMaterial({map,vertexColors:true,roughness:.86,side:T.DoubleSide});
  surfaces.set(kind,mat);return mat;
}

function mesh(group,name,g,material){
  const part=new T.Mesh(g,material);part.name=name;
  part.castShadow=part.receiveShadow=true;group.add(part);
  return part;
}
function geometry(pos,uv,color,idx,normals){
  const geo=new T.BufferGeometry();
  for(const [key,values,n] of [['position',pos,3],['uv',uv,2],['color',color,3]])
    geo.setAttribute(key,new T.Float32BufferAttribute(values,n));
  geo.setIndex(idx);
  if(normals)geo.setAttribute('normal',new T.Float32BufferAttribute(normals,3));
  else geo.computeVertexNormals();
  return geo;
}

function topGeometry(outline,level,seed,stump=true){
  const pos=[],uv=[],color=[],index=[],rand=noise(seed);
  const count=outline.length, angle=rand()*tau;
  const point=([x,z],scale,offset,value)=>{
    const v=pos.length/3;
    pos.push(x*scale,level+offset,z*scale);
    uv.push(.5+.493*scale*cos(Math.atan2(z,x)+angle),.5+.493*scale*sin(Math.atan2(z,x)+angle));
    color.push(value,value,value);
    return v;
  };
  const center=point([0,0],0,.003,1);
  for(let i=0;i<count;i++){
    const p=outline[i];
    const edge=rand();
    const j=point(p,.78,.006,.99);
    point(p,.916,.009+rand()*.008,1.06);
    point(p,1.006,.004+edge*.014,.47);
    point(p,1.016,-.013,.19);
    const next=1+4*((i+1)%count);
    index.push(center,next,j);
    for(let k=0;k<3;k++)index.push(j+k,next+k,j+k+1,next+k,next+k+1,j+k+1);
  }
  if(stump){
    for(let i=0;i<count;i++){
      if(rand()<.48)continue;
      const a=outline[i], b=outline[(i+1)%count];
      const j=point(a,.9,.009,.81);
      point(b,.94,.009,.93);
      point(a,.96,.025+rand()**2*.087,1.17);
      point(b,.99,.007,.45);
      index.push(j,j+1,j+2,j+1,j+3,j+2,j,j+2,j+3);
    }
  }
  return geometry(pos,uv,color,index);
}

// Clip the original trunk at each end of the free log. Keep the bark UVs
// and normals. Only the main trunk contributes to the ring of exposed wood.
function clippedStem(g,height,outline=null){
  const indices=g.index.array,p=g.attributes.position.array;
  const inside=new Uint8Array(g.attributes.position.count);
  for(let i=0;i<inside.length;i++)inside[i]=outline?p[3*i+1]<=height:p[3*i+1]>=height;

  // A triangle with two surviving corners becomes a quad. Size the final
  // buffers up front so felling several trees needs no per-face scratch arrays.
  let vertices=0,triangles=0;
  for(let i=0;i<indices.length;i+=3){
    const kept=inside[indices[i]]+inside[indices[i+1]]+inside[indices[i+2]];
    if(!kept)continue;
    vertices+=kept===2?4:3;
    triangles+=kept===2?2:1;
  }
  const result=new T.BufferGeometry();
  const Index=vertices>65535?T.Uint32BufferAttribute:T.Uint16BufferAttribute;
  const index=new Index(3*triangles,1);
  result.setIndex(index);
  const channels=['position','uv','color','normal'].map(key=>{
    const src=g.attributes[key],size=src.itemSize;
    const dst=new T.Float32BufferAttribute(vertices*size,size);
    result.setAttribute(key,dst);
    return {src,dst,size};
  });
  let vertex=0,offset=0;
  for(let i=0;i<indices.length;i+=3){
    const start=vertex;
    for(let j=0;j<3;j++){
      const a=indices[i+j],b=indices[i+(j+1)%3];
      if(inside[a]){
        for(const {src,dst} of channels)dst.copyAt(vertex,src,a);
        vertex++;
      }
      if(inside[a]===inside[b])continue;
      const y=p[3*a+1],t=(height-y)/(p[3*b+1]-y);
      for(const {src,dst,size} of channels){
        for(let k=0;k<size;k++){
          const value=src.array[a*size+k];
          dst.array[vertex*size+k]=value+t*(src.array[b*size+k]-value);
        }
      }
      // Keep full precision until the stump rim has been sorted and welded.
      if(outline&&i<g.userData.stemIndexCount){
        const x=p[3*a],z=p[3*a+2];
        outline.push([x+t*(p[3*b]-x),z+t*(p[3*b+2]-z)]);
      }
      vertex++;
    }
    for(let j=start+2;j<vertex;j++){
      index.array[offset++]=start;
      index.array[offset++]=j-1;
      index.array[offset++]=j;
    }
  }
  return result;
}

function stumpGeometry(tree,geometry,scaleY){
  const outline=[],height=stumpHeight(tree)/scaleY;
  const root=clippedStem(geometry,height,outline);
  const rim=outline.sort((a,b)=>Math.atan2(a[1],a[0])-Math.atan2(b[1],b[0]))
    .filter(([x,z],i,a)=>!i||Math.hypot(x-a[i-1][0],z-a[i-1][1])>.003);
  return {root,top:topGeometry(rim,height,tree.index+7)};
}

// Only cut CPU buffers during wind-up. A cancelled swing never registers a
// mesh with the renderer. Choose materials at impact, after removing scars.
export function prepareCut(tree,{geometry,scaleY}){
  const cut=stumpGeometry(tree,geometry,scaleY);
  cut.crown=clippedStem(geometry,(stumpHeight(tree)+2.36)/scaleY);
  // Otherwise culling computes all three spheres on the impact frame.
  cut.root.computeBoundingSphere();
  cut.top.computeBoundingSphere();
  cut.crown.computeBoundingSphere();
  return cut;
}

export function stumpFrom(tree,near,prepared){
  const group=new T.Group(),stem=near.children[0];
  group.name='Stump_'+tree.index;
  group.scale.copy(near.scale);group.quaternion.copy(near.quaternion);
  group.position.copy(near.parent.position);
  const {root,top}=prepared??stumpGeometry(tree,stem.geometry,near.scale.y);
  mesh(group,'RootBark',root,stem.material);
  mesh(group,'EndGrain',top,crosscut(tree.kind));
  return group;
}

export function fallingCrown(near,base=0,prepared){
  const group=new T.Group(),upper=new T.Group();
  group.add(upper);upper.scale.copy(near.scale);upper.quaternion.copy(near.quaternion);
  upper.position.y=-base;
  const [stem,leaves]=near.children;
  const crownStem=prepared?.crown??clippedStem(stem.geometry,(base+2.36)/near.scale.y);
  const wood=mesh(upper,'UpperStem',crownStem,stem.material.clone());
  const crown=leaves.clone();
  crown.material=leaves.material.clone();
  if(!crown.material.isNodeMaterial)crown.material.onBeforeCompile=leaves.material.onBeforeCompile;
  upper.add(crown);
  const align=new T.Quaternion().setFromAxisAngle(new T.Vector3(0,0,1),-PI/2);
  return {
    group,
    update(fall){
      // A cut can outlive its fade (notably between film shots). At zero
      // opacity the crown would link two unused variants without alpha test.
      group.visible=fall.fade<1;
      if(!group.visible)return;
      const {x,y,height,rotation,axis}=fall.pose||fall.log;
      const t=fall.fade,fade=t*t*(3-2*t);
      group.position.set(x-96-1.2*axis.x,height-1.2*axis.y-2.65*t*t,y-64-1.2*axis.z);
      group.quaternion.fromArray(rotation).multiply(align);
      for(const part of [wood,crown]){
        const m=part.material;
        if(t>0&&!m.transparent){
          m.transparent=true;m.depthWrite=false;m.needsUpdate=true;
        }
        part.castShadow=fade<.25;
        m.opacity=1-fade;
        if(part===crown)m.alphaTest=leaves.material.alphaTest*m.opacity;
      }
    },
    dispose(){
      releaseClone(group);wood.geometry.dispose();wood.material.dispose();crown.material.dispose();
    }
  };
}

export function cutLog(kind='pine') {
  const log=new T.Group(),body=new T.Group();
  log.name='Timber_'+kind;log.add(body);body.rotation.z=PI/2;
  const pos=[],uv=[],color=[],idx=[],outline=[],sides=23,c=new T.Color(colors[kind][0]);
  for(let j=0;j<4;j++){
    for(let i=0;i<=sides;i++){
      const a=i*tau/sides;
      const r=.205*(1+.045*cos(5*a)+.026*sin(8*a));
      const x=r*cos(a), z=r*sin(a);
      if(!j&&i<sides)outline.push([x,z]);
      const n=pos.length/3;
      pos.push(x,-1.2+j*.8,z);
      uv.push(i/sides,j*.36);
      const value=.98+.14*sin(a*4+j*.17);
      color.push(c.r*value,c.g*value,c.b*value);
      if(i&&j)idx.push(n-sides-2,n-1,n,n-sides-2,n,n-sides-1);
    }
  }
  mesh(body,'LogBark',geometry(pos,uv,color,idx),
    new T.MeshLambertMaterial({map:barkTexture(kind==='birch'),vertexColors:true}));
  const end=mesh(body,'EndGrain',topGeometry(outline,1.2,813,false),crosscut(kind));
  const other=end.clone();other.scale.y=-1;body.add(other);
  return log;
}

// Every scar has a centre on the actual mesh in trunk-local coordinates.
// Nearby hits widen one wedge. A cut on the back cannot show through the front.
export function scarredBark(bark){
  const m=bark.clone();
  const marks=Array.from({length:12},()=>new T.Vector4(0,0,0,0));
  m.onBeforeCompile=shader=>{
    shader.uniforms.scars={value:marks};
    shader.vertexShader='varying vec3 branch;\n'+shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\nbranch=position;');
    shader.fragmentShader='varying vec3 branch;uniform vec4 scars[12];\n'+shader.fragmentShader
      .replace('#include <color_fragment>',`
        #include <color_fragment>
        for(int i=0;i<12;i++){
          vec4 scar=scars[i];
          if(scar.w<=0.) break;
          vec3 d=branch-scar.xyz;
          float across=dot(d.xz,normalize(vec2(scar.z,-scar.x)+vec2(.0001)));
          float cut=d.y+.14*across+.005*sin(across*53.);
          float inside=(.155+.14*scar.w-length(d.xz))*(.23+.18*scar.w)-abs(cut);
          if(inside>-.012){
            vec3 sap=mix(vec3(.54,.18,.042),vec3(1.,.72,.26),smoothstep(.0,.063,abs(cut)));
            sap*=.91+.07*sin(215.*cut+across*31.);
            diffuseColor.rgb=inside<.0?vec3(.165,.04,.01):sap;
            totalEmissiveRadiance+=sap*.09;
            break;
          }
        }
      `);
  };
  m.customProgramCacheKey=()=> 'split-bark';
  return {material:effects?effects.notch(m,marks):m,marks};
}

export function notch(near){
  const trunk=near.children[0],bark=trunk.material;
  const {material,marks}=scarredBark(bark);
  trunk.material=material;
  return {
    update(tree){
      marks.forEach((v,i)=>{
        const p=tree.marks.at(-1-i);
        if(p)v.set(p.x,p.y,p.z,Math.sqrt(p.damage/tree.wood.hp));
        else v.w=0;
      });
    },
    remove(){trunk.material.dispose();trunk.material=bark}
  };
}

export function woodChips(scene){
  const count=30;
  const pieces=new T.InstancedMesh(new T.BoxGeometry(1,1,1),new T.MeshLambertMaterial(),count);
  pieces.name='BarkChips';pieces.visible=false;
  pieces.frustumCulled=false;scene.add(pieces);
  const rand=noise(481),shape=new T.Object3D();
  const chips=Array.from({length:count},(_,i)=>{
    pieces.setColorAt(i,new T.Color([0xffe9ae,0xe3a04d,0x965029,0xffce75][i%4]));
    return {a:(rand()-.5)*2.7,v:.6+2.5*rand(),rise:.4+2.3*rand(),size:.5+.65*rand()};
  });
  let age=1,angle=0;
  return {
    trigger(origin,tree,s){
      angle=Math.atan2(s.y-tree.y,s.x-tree.x);
      pieces.position.copy(origin);
      pieces.count=tree.cut?count:14;age=s.stroke?0:-.09;
    },
    update(dt){
      age+=dt;
      pieces.visible=age>=0&&age<.63;
      if(!pieces.visible)return;
      for(let i=0;i<pieces.count;i++){
        const {a,v,rise,size}=chips[i],r=v*age;
        shape.position.set(cos(angle+a)*r,age*(rise-6.4*age),sin(angle+a)*r);
        shape.rotation.set(age*14+a,age*20+i,a+age*7);
        const k=size*Math.min(1,(.63-age)*5);
        shape.scale.set(.089*k,.036*k,.017*k);shape.updateMatrix();
        pieces.setMatrixAt(i,shape.matrix);
      }
      pieces.instanceMatrix.needsUpdate=true;
    }
  };
}

// Use the same packed timber and grain as the player's load. Instance the
// original 4/3/2 stack so the cabin's nine logs still cost three draws.
export function firewood(scene,original,prototype){
  if(original)original.visible=false;
  prototype.updateMatrixWorld(true);
  const transform=new T.Object3D(),base=new T.Matrix4();
  prototype.traverse(part=>{
    if(!part.isMesh)return;
    const logs=new T.InstancedMesh(part.geometry,part.material,9);
    logs.name='SplitFirewood';logs.castShadow=logs.receiveShadow=true;
    let i=0;
    for(let row=0;row<3;row++)for(let j=0;j<4-row;j++){
      transform.position.set(28-96,.3+.49*row,104+.55*j+.275*row-64);
      transform.rotation.x=i*2.14;
      transform.scale.set(4/2.4,.268/.205,.268/.205);
      transform.updateMatrix();
      logs.setMatrixAt(i++,base.multiplyMatrices(transform.matrix,part.matrixWorld));
    }
    scene.add(logs);
  });
}
