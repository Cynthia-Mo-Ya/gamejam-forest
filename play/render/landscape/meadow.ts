import * as T from '../../vendor/three.module.min.js';
import {effects} from '../../gpu/effects.ts';
import type {Valley} from '../../data/valley.ts';
import type {Point} from '../../../packages/core/math.ts';
import {random} from '../random.ts';
import type {field} from './terrain-sample.ts';
import type {Openings} from './terrain-visibility.ts';

const {PI,sin,cos,abs,max}=Math;
const tau=PI*2;

// Near tufts keep the fold at the root and both bends of the silhouette.
// The same seed keeps root positions stable as a clump swaps detail levels.
function tuft(level:number,mobile:boolean){
  const pos:number[]=[],color:number[]=[],norm:number[]=[],idx:number[]=[],r=random(238);
  const count=(mobile?[13,10,5]:[24,17,10])[level];
  function vertex(x:number,y:number,z:number,nx:number,nz:number,c:number,warmth:number){
    pos.push(x,y,z);
    norm.push(nx,1,nz);
    color.push(c*(1+warmth),c,c*(1-warmth*.7));
    return pos.length/3-1;
  }
  for(let i=0;i<count;i++){
    const angle=2.4*i+.64*r(),dist=.25*Math.sqrt(r());
    const ox=cos(angle)*dist,oz=sin(angle)*dist;
    const lean=angle+r()*1.4-.7,facing=lean+1.57+r()*1.8-.9;
    const dx=cos(lean),dz=sin(lean),wx=cos(facing),wz=sin(facing);
    const h=(.22+.29*r())*(1.16-dist*1.58),curl=(.066+r()*.23+dist*.72)*h;
    const w=(.012+r()*.016)*[1,1.29,1.63][level]*(mobile?1.4:1);
    const lum=.81+r()*.30,warmth=r()*.25-.12;
    const row=(t:number,j:number)=>{
      const f=t*t*(1.36-.36*t);
      const half=w*(1-.42*t-t*t*.58);
      const curve=curl*f+(j===0?.28*half:0);
      const x=ox+dx*curve+j*wx*half,z=oz+dz*curve+j*wz*half;
      const c=lum*(.24+1.19*t+(.052*j));
      return vertex(x,t===0?-.074:h*t,z,.26*dx+.17*j*wx,.26*dz+.17*j*wz,c,warmth+t*.065);
    };
    const lo=row(0,-1);
    if(level===0&&!mobile){
      const fold=row(0,0),hi=row(0,1);
      const a=row(.43,-1),b=row(.43,1),c=row(.78,-1),d=row(.78,1);
      idx.push(lo,fold,a, a,fold,b, fold,hi,b, a,b,c, c,b,d, c,d,row(1,0));
    }else{
      row(0,1);
      if(level<2){
        const k=row(.59,-1);row(.59,1);
        idx.push(lo,lo+1,k,k,lo+1,k+1,k,k+1,row(1,0));
      }else idx.push(lo,lo+1,row(1,0));
    }
  }
  const geometry=new T.BufferGeometry();
  for(const [key,values] of [['position',pos],['normal',norm],['color',color]] as const)
    geometry.setAttribute(key,new T.Float32BufferAttribute(values,3));
  geometry.setIndex(idx);geometry.computeBoundingSphere();
  return geometry;
}

interface Destination extends Point {ready:boolean}
export function meadow(scene:T.Scene,sample:ReturnType<typeof field>,mobile:boolean,
                       {width,height}:Pick<Valley,'width'|'height'>){
  const tiers=[0,1,2].map(i=>tuft(i,mobile));
  let material=new T.MeshLambertMaterial({side:T.DoubleSide,vertexColors:true});
  const clock={value:0};
  if(effects)material=effects.grass(material,clock);
  else{
    material.customProgramCacheKey=()=> 'bent-grass';
    material.onBeforeCompile=shader=>{
      shader.uniforms.uWind=clock;
      shader.vertexShader='uniform float uWind;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
        #include <begin_vertex>
        vec2 base=instanceMatrix[3].xz;
        float wave=sin(dot(base,vec2(.54,.26))-uWind*1.65);
        float wind=.6+wave*.33+.25*sin(base.x*.93-base.y*.44-uWind*1.13);
        // Roots stay fixed while the tips bow together, independent of clump rotation.
        vec2 swing=vec2(.32,.13)*wind*pow(max(0.,position.y),2.);
        transformed.x+=dot(instanceMatrix[0].xz,swing);
        transformed.z+=dot(instanceMatrix[2].xz,swing);
      `);
      // Both sides of a blade scatter skylight from above.
      shader.fragmentShader=shader.fragmentShader.replace('#include <normal_fragment_begin>',
        T.ShaderChunk.normal_fragment_begin.replace('normal *= faceDirection;',''));
    };
  }
  const size=6,side=17,ob=new T.Object3D(),tint=new T.Color();
  const columns=Math.ceil(width/size);
  const batches:T.InstancedMesh[]=[],cache=new Map<number,T.InstancedMesh>(),pool:T.InstancedMesh[]=[];
  function populate(bx:number,by:number){
    const r=random(511+bx*1499+by*211);
    const shuffle=random(37+bx*211+by*1499);
    const mesh=pool.pop()||new T.InstancedMesh(tiers[0],material,side*side);
    let n=0,bottom=Infinity,top=-Infinity;
    for(let i=0;i<side;i++)for(let j=0;j<side;j++){
      const x=bx+size*(i+r())/side,y=by+size*(j+r())/side;
      if(x>width||y>height)continue;
      const f=sample(x,y);
      if(f.cover<.09||r()>Math.min(1,.62+f.cover))continue;
      const sx=(.81+r()*.48)*(mobile?1.19:1);
      bottom=Math.min(bottom,f.y);top=Math.max(top,f.y);
      ob.position.set(x-96,f.y-.018,y-64);ob.rotation.y=r()*tau;
      ob.scale.set(sx,f.cover*(.79+.38*r()),sx);ob.updateMatrix();
      // Keep the same blades at full quality. At lower density each prefix
      // should sample the entire patch, not just the first rows.
      const slot=Math.floor(shuffle()*(n+1));
      if(slot!==n){
        mesh.instanceMatrix.array.copyWithin(n*16,slot*16,slot*16+16);
        mesh.instanceColor!.array.copyWithin(n*3,slot*3,slot*3+3);
      }
      mesh.setMatrixAt(slot,ob.matrix);
      tint.copy(f.grass).multiplyScalar(.9+r()*.22);
      mesh.setColorAt(slot,tint);n++;
    }
    mesh.count=n;
    mesh.userData.blades=n;
    mesh.receiveShadow=true;
    mesh.visible=mesh.userData.inRange=false;
    mesh.name='Meadow_'+bx+'_'+by;
    if(n){
      mesh.instanceMatrix.needsUpdate=true;
      mesh.instanceColor!.needsUpdate=true;
      // A recycled mesh can still have the distant tier from its last use.
      // Use the same bounds regardless of how we approached this patch.
      mesh.geometry=tiers[0];
      mesh.computeBoundingSphere();
      // A patch is only knee-high. Its enclosing sphere extends several
      // metres above it and would show through almost every window.
      // Bound all three tiers and the wind swing while filling the patch,
      // avoiding another walk over the instances whenever it is recycled.
      mesh.boundingBox??=new T.Box3();
      mesh.boundingBox.min.set(bx-96-1.3,bottom-.2,by-64-1.3);
      mesh.boundingBox.max.set(bx-96+size+1.3,top+1,by-64+size+1.3);
    }
    if(!mesh.parent)scene.add(mesh);
    return mesh;
  }
  // Keep the first ring beyond the visible grass for camera turns. On phones
  // the nearest omitted 6 m cell starts at least 30 m away, outside even a
  // 27 m view plus the tuft overhang. The eight neighbours still cover reversals.
  const radiusSquared=mobile?34:42,radius=Math.floor(Math.sqrt(radiusSquared));
  let ahead:Destination|null=null,release=false;
  function trim(cx:number,cy:number){
    for(const [id,mesh] of cache){
      const i=id%columns,j=Math.floor(id/columns);
      const dx=max(0,abs(i-cx)-1),dy=max(0,abs(j-cy)-1);
      if(dx*dx+dy*dy<=radiusSquared)continue;
      if(ahead&&(i-ahead.x)**2+(j-ahead.y)**2<=radiusSquared)continue;
      cache.delete(id);
      mesh.visible=false;
      pool.push(mesh);
    }
  }
  function moveTo(cx:number,cy:number){
    for(const mesh of batches)mesh.visible=false;
    batches.length=0;
    trim(cx,cy);
    fill(cx,cy);
  }
  function fill(cx:number,cy:number,prefetch=0){
    for(let i=cx-radius;i<=cx+radius;i++)for(let j=cy-radius;j<=cy+radius;j++){
      if(i<0||j<0||i*size>=width||j*size>=height||(cx-i)**2+(cy-j)**2>radiusSquared)continue;
      const id=i+j*columns;
      let mesh=cache.get(id);
      if(!mesh){
        mesh=populate(i*size,j*size);
        cache.set(id,mesh);
        if(prefetch&&--prefetch===0)return false;
      }
      if(!prefetch)batches.push(mesh);
    }
    return true;
  }
  const reach=mobile?27:39,full=mobile?14:18;
  let lastCellX:number|undefined,lastCellY:number,lastX:number,lastY:number;
  function sway(camera:T.Camera,time:number,density:number,state:Point){
    clock.value=time;
    const x=(camera.position.x+96)/size,y=(camera.position.z+64)/size;
    const cx=Math.floor(x),cy=Math.floor(y);
    if(cx!==lastCellX||cy!==lastCellY){
      moveTo(cx,cy);
      lastCellX=cx;lastCellY=cy;
    }else if(state.x!==lastX||state.y!==lastY){
      // Look one cell ahead along player motion. Rotating the camera while
      // standing still can reuse the cache without generating a new fringe.
      const dx=state.x-lastX,dy=state.y-lastY,step=Math.hypot(dx,dy);
      fill(Math.floor(x+dx/step),Math.floor(y+dy/step),step>size/20?2:1);
    }
    if(release){
      // Wait until the handoff camera has claimed its patches. Dispose
      // only extra instance buffers, never the shared blades or material.
      trim(cx,cy);
      for(const mesh of pool){mesh.removeFromParent();mesh.dispose()}
      pool.length=0;
      release=false;
    }
    lastX=state.x;lastY=state.y;
    for(const mesh of batches){
      if(!mesh.userData.blades)continue;
      const c=mesh.boundingSphere!.center;
      const d=(c.x-camera.position.x)**2+(c.z-camera.position.z)**2
        +Math.max(0,camera.position.y-c.y-2)**2;
      mesh.visible=mesh.userData.inRange=d<reach*reach;
      if(!mesh.visible)continue;
      // The shuffled prefix removes scattered tufts, never a whole row.
      // Fade only the distant tier and keep all close grass in high mode.
      const fade=Math.max(0,(d-full*full)/(reach*reach-full*full));
      mesh.count=Math.ceil(Math.ceil(mesh.userData.blades*(1-.88*fade))*density);
      mesh.geometry=tiers[d<8*8?0:d<full*full?1:2];
    }
  }
  // A hard camera cut can cross the whole map. Keep only the next
  // destination in addition to the normal travelling window. Preparation
  // never adds patches to the live view or changes its visible counts.
  sway.prefetch=(x:number,y:number,budget=3)=>{
    const cx=Math.floor(x/size),cy=Math.floor(y/size);
    if(ahead?.x!==cx||ahead.y!==cy){
      ahead={x:cx,y:cy,ready:false};
      if(lastCellX!==undefined)trim(lastCellX,lastCellY);
    }
    return ahead.ready||=fill(cx,cy,budget);
  };
  sway.finishPrefetch=()=>{
    ahead=null;
    release=true;
  };
  let clipped=false;
  sway.prepareView=(openings:Openings)=>{
    if(!openings&&!clipped)return;
    for(const mesh of batches){
      mesh.visible=mesh.count>0&&mesh.userData.inRange&&(!openings||openings(mesh.boundingBox!));
    }
    clipped=!!openings;
  };
  return sway;
}
