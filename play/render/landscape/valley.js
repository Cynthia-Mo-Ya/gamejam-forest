import {rootGrid} from './root-grid.ts';
import {touchScreen} from '../../runtime/viewport.ts';
import {staged} from '../../runtime/loading-steps.ts';
import {effects} from '../../gpu/effects.ts';
import {groundVisibility} from './terrain-visibility.js';
import {understory} from '../forest/understory.ts';
import {summerSky, weathering, river} from './weather.js';
import {riverBounds} from '../../../packages/world/river-geometry.ts';
import {riverbed} from './riverbed.js';
import {field,sampleGrid,gridGeometry} from './terrain-sample.ts';
import {den} from './den.js';
import {guardrails} from './guardrails.js';
import {alpine} from '../forest/alpine.ts';
import {cliffs} from './cliffs.js';
import {rockVisibility} from './rock-visibility.js';
import {sunlitView} from '../sun-shadow.js';
import * as T from '../../vendor/three.module.min.js';

const {PI,sin,cos,abs,min,max}=Math;
const tau=PI*2;
const rnd=(seed)=>()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);

function* groundMesh(terrain,sample,grain,mobile,water,layout,grid){
  const {height}=layout,[left,right]=riverBounds(layout);
  const data=grid??(yield* sampleGrid(layout,mobile,sample));
  const geo=gridGeometry(layout,data);
  // Geometry is already in world coordinates. Blender centres the base mesh
  // at the new valley midpoint, while the game retains its original origin.
  terrain.position.set(0,0,0);
  terrain.geometry.dispose();
  terrain.geometry=geo;
  const m=new T.MeshLambertMaterial({vertexColors:true});
  m.customProgramCacheKey=()=> 'ochre';
  m.onBeforeCompile=s=>{
    Object.assign(s.uniforms,water??{shore:{value:grain},riverTime:{value:0},grain:{value:grain},
      shoreRect:{value:new T.Vector3(left,right-left,height)}});
    s.vertexShader='attribute vec2 trail;varying vec4 soil;varying float bedY;\n'+s.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\nsoil=vec4(position.xz,trail);bedY=position.y;');
    s.fragmentShader='uniform sampler2D grain,shore;uniform vec3 shoreRect;uniform float riverTime;varying float bedY;varying vec4 soil;\n'+s.fragmentShader.replace('#include <color_fragment>',`
      #include <color_fragment>
      vec2 p=soil.xy;
      vec4 a=texture2D(grain,p*.084);
      vec4 b=texture2D(grain,vec2(p.x*.38-.12*p.y,.12*p.x+.38*p.y));
      vec4 grit=texture2D(grain,p*.83);
      float d=abs(soil.z-.94-.16*(a.r-.5)-.068*(a.g-.5));
      float dust=smoothstep(.2,.59,a.r)*(.6+.58*b.r);
      float rut=((1.-smoothstep(.035,.265,d))*.19+.09*(1.-smoothstep(.0,.035,abs(d-.107))))*dust;
      float small=smoothstep(.61,.8,grit.g)*smoothstep(.46,.66,b.r);
      float light=1.+(a.r-.5)*.44+(a.g-.5)*.32+(b.g-.5)*.32+(grit.b-.5)*.16;
      diffuseColor.rgb*=light*(1.-small*.39-rut);
      diffuseColor.rgb+=vec3(.15,.1,.07)*smoothstep(.68,.74,b.b)*smoothstep(.41,.64,a.g);
      if(bedY<-.35){
        vec2 point=p+vec2(96.,64.);
        float pool=smoothstep(.47,1.45,-bedY+.34*(a.r-.5)+.18*(b.g-.5));
        float ao=texture2D(shore,(point-vec2(shoreRect.x,0.))/shoreRect.yz).r;
        vec2 phase=vec2(.013,.028)*riverTime;
        float u=texture2D(grain,p*.195+phase).g;
        float v=texture2D(grain,p*.137-phase.yx+vec2(.064*u,.0)).g;
        float focus=1.-smoothstep(.018,.069,abs(u+.8*v-.9));
        float soak=smoothstep(.35,.69,-bedY);
        vec3 tint=mix(vec3(1.),vec3(.147,.63,.80),pool);
        diffuseColor.rgb*=mix(vec3(1.),tint*(.88+.31*(v-.5)),soak);
        diffuseColor.rgb+=vec3(.063,.092,.075)*focus*smoothstep(.64,.84,-bedY);
        diffuseColor.rgb*=1.-ao*.6*soak;
      }
    `);
  };
  terrain.material=effects?effects.ground(m,water??{shore:{value:grain},riverTime:{value:0},grain:{value:grain},
    shoreRect:{value:new T.Vector3(left,right-left,height)}}):m;
  terrain.receiveShadow=true;
  return groundVisibility(terrain,data.cols,data.rows);
}

// Near tufts keep the fold at the root and both bends of the silhouette.
// The same seed keeps root positions stable as a clump swaps detail levels.
function tuft(level,mobile){
  const pos=[],color=[],norm=[],idx=[],r=rnd(238);
  const count=(mobile?[13,10,5]:[24,17,10])[level];
  function vertex(x,y,z,nx,nz,c,warmth){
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
    const row=(t,j)=>{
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
  for(const [key,values] of [['position',pos],['normal',norm],['color',color]])
    geometry.setAttribute(key,new T.Float32BufferAttribute(values,3));
  geometry.setIndex(idx);geometry.computeBoundingSphere();
  return geometry;
}

export function meadow(scene,sample,mobile,{width,height}){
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
  const columns=Math.ceil(width/size),batches=[],cache=new Map(),pool=[];
  function populate(bx,by){
    const r=rnd(511+bx*1499+by*211);
    const shuffle=rnd(37+bx*211+by*1499);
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
        mesh.instanceColor.array.copyWithin(n*3,slot*3,slot*3+3);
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
      mesh.instanceColor.needsUpdate=true;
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
  let ahead,release=false;
  function trim(cx,cy){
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
  function moveTo(cx,cy){
    for(const mesh of batches)mesh.visible=false;
    batches.length=0;
    trim(cx,cy);
    fill(cx,cy);
  }
  function fill(cx,cy,prefetch=0){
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
  let lastCellX,lastCellY,lastX,lastY;
  function sway(camera,time,density,state){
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
      const c=mesh.boundingSphere.center;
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
  sway.prefetch=(x,y,budget=3)=>{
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
  sway.prepareView=openings=>{
    if(!openings&&!clipped)return;
    for(const mesh of batches){
      mesh.visible=mesh.count>0&&mesh.userData.inRange&&(!openings||openings(mesh.boundingBox));
    }
    clipped=!!openings;
  };
  return sway;
}

export const sunlitValley=staged(function*(scene,layout,names,ground,renderer,grain=weathering(),grid){
  const mobile=touchScreen();
  const sky=summerSky(scene);
  yield;
  const water=names.River_Water?riverbed(scene,layout,grain,mobile):null;
  yield;
  const current=river(scene,layout,names.River_Water,water);
  scene.fog=new T.FogExp2(0xf9e0c4,.0075);
  if(effects)scene.fogNode=effects.atmosphere(scene.fog);
  const sun=new T.DirectionalLight(0xffdda3,3.94);
  scene.add(new T.HemisphereLight(0xd1e5ff,0xffb968,1.03),sun,sun.target);
  renderer.shadowMap.enabled=true;
  renderer.shadowMap.type=T.PCFShadowMap;
  sun.castShadow=true;
  const rim=new T.DirectionalLight(0xffeed3,.29);
  rim.position.set(24,18,46);scene.add(rim);
  const shadow=sun.shadow;
  const resolution=mobile?1024:Math.min(renderer.capabilities?.maxTextureSize||4096,4096);
  const extent=mobile?26:43;
  shadow.mapSize.set(resolution,resolution);
  Object.assign(shadow.camera,{near:1,far:162,left:-extent,right:extent,top:extent,bottom:-extent});
  shadow.camera.updateProjectionMatrix();
  shadow.bias=-.00018;shadow.normalBias=mobile?.036:.021;
  for(const [name,o] of Object.entries(names)){
    if(!o.isMesh)continue;
    if(/^(Ridge_|Roads_Outer|Foliage_Hedges|Grass_|Flowers_|Wildflowers|Understory)/.test(name))o.visible=false;
    if(/^(Building_|Bridge_|Detail_|Den_|Home_|Claw_|Vehicle_|Hive_|Market_|Road_)/.test(name))o.castShadow=true;
    o.receiveShadow=true;
  }
  const roots=rootGrid(layout),sample=field(layout,ground,roots);
  const visibleGround=yield* groundMesh(names.Terrain_Valley,sample,grain,mobile,water,layout,grid);
  yield;
  const walls=cliffs(scene,grain,mobile,layout,names.Terrain_Valley);
  const prepareRocks=rockVisibility(walls,scene.getObjectByName('River_Cobbles'));
  if(layout.nodes.D&&grain)den(scene,layout,names,ground,grain,mobile);
  yield;
  understory(scene,layout,sample,mobile);
  yield;
  const sway=meadow(scene,sample,mobile,layout);
  guardrails(scene,layout,ground);
  yield;
  const wildflowers=alpine(scene,layout,ground,roots);
  let density=1,lead=7;
  function light(camera,state,t=0){
    sky.position.copy(camera.position);
    const sx=Math.round((state.x-96+cos(state.yaw)*lead)*2)/2;
    const sz=Math.round((state.y-64+sin(state.yaw)*lead)*2)/2;
    const sy=Math.round(ground(state.x,state.y)*2)/2;
    sun.position.set(sx-41,sy+49,sz+32);sun.target.position.set(sx,sy,sz);
    sway(camera,t,density,state);wildflowers(camera);current(t,state);
  }
  light.prefetch=sway.prefetch;
  light.finishPrefetch=sway.finishPrefetch;
  light.render=sunlitView(renderer,scene,sun);
  light.prepareView=(camera,reflection,openings)=>{
    visibleGround(camera,reflection,openings);
    const cast=!reflection&&(shadow.autoUpdate||shadow.needsUpdate);
    prepareRocks(camera,cast?shadow.getFrustum():null,openings);
    sway.prepareView(openings);
  };
  light.setQuality=(quality,closeUp=false)=>{
    density=quality.grass;
    // Frame the actors instead of looking ahead along the gameplay path.
    // A tighter frustum keeps contact detail even on a 512px shadow map.
    const wasCloseUp=lead===0;
    lead=closeUp?0:7;
    const radius=closeUp?10:extent;
    if(closeUp!==wasCloseUp){
      Object.assign(shadow.camera,{left:-radius,right:radius,top:radius,bottom:-radius});
      shadow.camera.updateProjectionMatrix();
      shadow.needsUpdate=true;
    }
    // The phone film borrows the prepared gameplay world. Resizing a TSL
    // shadow twice discards all of the cabin's bind groups at both cuts.
    // Reuse its 512/1024 target with the tighter camera and sparse grass.
    if(closeUp&&renderer.isWebGPURenderer)return;
    const size=Math.min(quality.shadow,resolution);
    if(shadow.mapSize.x===size)return;
    shadow.mapSize.set(size,size);
    if(renderer.isWebGPURenderer){
      // Invalidate all TSL bind groups that sample this light, including
      // those for the mirror. Resizing just the target keeps stale views.
      sun.dispose();
      shadow.map=null;
      shadow.needsUpdate=true;
    }else{
      shadow.map?.dispose();
      shadow.map=null;
    }
  };
  return light;
});
