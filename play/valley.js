import {effects} from './gpu/effects.js';
import {groundVisibility} from './terrain-visibility.js';
import {understory} from './understory.js';
import {summerSky, weathering, river} from './weather.js';
import {riverbed,riverBounds,rowStep} from './riverbed.js';
import {riverX,riverBed,distances,onBridge} from './travel.js';
import {den} from './den.js';
import {guardrails} from './guardrails.js';
import {alpine} from './alpine.js';
import {elevation} from './mountain.js';
import {cliffs} from './cliffs.js';
import {rockVisibility} from './rock-visibility.js';
import {sunlitView} from './sun-shadow.js';
import {cableStops,terminal} from './cable-plan.js';
import * as T from './vendor/three.module.min.js';

const {PI,sin,cos,abs,min,max}=Math;
const tau=PI*2;
const rnd=(seed)=>()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
const clamp=x=>min(1,max(0,x));
// Local proximity for contact darkening and forest-floor clearings. Rendering
// samples only the 3x3 neighbouring cells, never the full list of trees.
function roots(layout){
  const cells=new Map(),stride=Math.ceil(layout.width/4)+3;
  for(const tree of layout.trees){
    const ix=tree.x>>2,iy=tree.y>>2;
    for(let a=ix-1;a<=ix+1;a++)for(let b=iy-1;b<=iy+1;b++){
      const key=a+b*stride;
      if(!cells.has(key))cells.set(key,[]);
      cells.get(key).push(tree);
    }
  }
  return (x,y)=>{
    const near=cells.get((x>>2)+stride*(y>>2));
    let dist=16;
    if(near)for(const tree of near){
      const r=((tree.x-x)**2+(tree.y-y)**2)/tree.scale**2;
      if(r<dist)dist=r;
    }
    return Math.sqrt(dist);
  };
}

function field(layout,ground){
  const stops=layout.cable?cableStops(layout):[];
  const rootDist=roots(layout),lane=distances(layout),blocks=Object.values(layout.buildings_minxy_maxxy);
  // Keep the approach clear between the street and the open showroom.
  const garage=layout.nodes.V;
  const forecourt=(x,y)=>garage&&x>=garage.x-5&&x<garage.x+9&&Math.abs(y-garage.y)<14;
  const shade=new T.Color('#46673a'),sun=new T.Color('#a7c957'),straw=new T.Color('#e6bd62');
  const dirt=new T.Color('#e8b378'),rut=new T.Color('#bb8051'),sand=new T.Color('#edbe82');
  const grass=new T.Color(),soil=new T.Color();
  const sample={grass,soil};
  const smooth=t=>(t=clamp(t),t*t*(3-2*t));
  return (x,y)=>{
    const d=abs(x-riverX(layout,y));
    const town=x>layout.nodes.T.x-12;
    const cabin=x>=13&&x<=27&&y>=89&&y<=101;
    const deck=onBridge(x,y,layout);
    const buildingBase=blocks.some(b=>x>b[0]&&x<b[2]&&y>b[1]&&y<b[3]);
    const bed=d<8.5?riverBed(d,y,layout):
      buildingBase?elevation(x,y):
      cabin||deck?0:ground(x,y)-.055;
    const wave=.25*sin(.49*x+.18*y)+.23*cos(.37*y-.15*x)+.11*sin(.86*y+.41*x)+.14*sin(1.82*x-.59*y);
    const fleck=.065*sin(x*3.52+sin(3*y))+.068*cos(4.1*y-.74*x);
    const [distance,center]=lane(x,y),edge=distance+wave*.74+fleck*2.3;
    const root=rootDist(x,y);
    const woodland=smooth((85-y)/11)*smooth((126-x)/20);
    const litter=(1-smooth((root-.44+wave*.77+fleck*1.3)/1.9))*woodland;
    const verge=smooth((edge+.44)/1.32);
    const berm=smooth((d-7.4)/1.85);
    const pasture=clamp(.365+wave*.44+.16*sin(x*.11+y*.2)+fleck*.37+(y>86?.16:0)-.14*woodland);
    const body=.42+.17*sin(.71*x-.24*y)+.16*cos(.59*y+.32*x)+.1*sin(1.3*x+1.7*y)+fleck;
    const garden=town&&(forecourt(x,y)||blocks.some(b=>x>b[0]-4&&x<b[2]+4&&y>b[1]-4&&y<b[3]+4));
    const wall=blocks.some(b=>x>b[0]-.72&&x<b[2]+.72&&y>b[1]-.72&&y<b[3]+.72);
    const height=(.04+.96*smooth((body-.09)*2.1))*smooth((edge+.26)/1.1)*berm*(1-litter*.99);
    grass.copy(shade).lerp(sun,smooth(pasture*1.77)).lerp(straw,smooth((pasture-.44)*1.95));
    grass.multiplyScalar((.86+.21*body+.28*fleck)*(.62+.38*smooth(root/3)));
    const trail=abs(center-.96);
    soil.copy(dirt).lerp(rut,.22*clamp(1-trail/.4)+.24*smooth(edge+1.25));
    if(d<8.9)soil.lerp(sand,1-berm);
    if(!wall)soil.lerp(grass,verge*berm*(garden?.16:.89)*(.55+.45*smooth(body*1.3)));
    soil.lerp(rut,litter);
    soil.multiplyScalar((.45+.55*smooth(root/1.55))*(1-.3*litter));
    soil.multiplyScalar(1+.07*wave+fleck*.43-.29*height*verge);
    sample.y=bed;
    const platform=stops.some(p=>abs(x-p.x)<terminal.halfWidth+.48&&abs(y-p.y)<terminal.halfDepth+.48);
    sample.cover=wall||garden||deck||platform||d<7.75?0:height;
    if(abs(x-70)<4&&y>11&&y<23)sample.cover*=smooth((y-20)/3);
    sample.edge=platform?-2:edge;sample.center=center;sample.root=root;
    return sample;
  };
}

function groundMesh(terrain,sample,grain,mobile,water,layout){
  // Keep half-metre relief at the river and over the southern ramps on phones.
  const xs=[],ys=[],{width,height}=layout,[left,right]=riverBounds(layout);
  for(let x=0;x<=width;x+=mobile&&(x<left||x>=right)?1:.5)xs.push(x);
  for(let y=0;y<=height;y+=rowStep(y,mobile))ys.push(y);
  const geo=new T.PlaneGeometry(width,height,xs.length-1,ys.length-1);
  const pos=geo.attributes.position,colors=new Float32Array(pos.count*3);
  const path=new Float32Array(pos.count*2);
  for(let i=0;i<pos.count;i++){
    const x=xs[i%xs.length],y=ys[Math.floor(i/xs.length)];
    const f=sample(x,y);
    pos.setXYZ(i,x-96,f.y,y-64);
    f.soil.toArray(colors,3*i);
    path[2*i]=min(5,f.center);path[2*i+1]=min(5,f.edge);
  }
  geo.setAttribute('color',new T.BufferAttribute(colors,3));
  geo.setAttribute('trail',new T.BufferAttribute(path,2));
  geo.deleteAttribute('uv');
  geo.computeVertexNormals();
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
  return groundVisibility(terrain,xs.length,ys.length);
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
  function moveTo(cx,cy){
    batches.length=0;
    for(const [id,mesh] of cache){
      mesh.visible=false;
      const dx=max(0,abs(id%columns-cx)-1),dy=max(0,abs(Math.floor(id/columns)-cy)-1);
      if(dx*dx+dy*dy>radiusSquared){
        cache.delete(id);
        pool.push(mesh);
      }
    }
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
        if(prefetch&&--prefetch===0)return;
      }
      if(!prefetch)batches.push(mesh);
    }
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

export function sunlitValley(scene,layout,names,ground,renderer,grain=weathering()){
  const mobile=typeof matchMedia==='function' && matchMedia('(pointer:coarse)').matches;
  const sky=summerSky(scene);
  const water=names.River_Water?riverbed(scene,layout,grain,mobile):null;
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
  const size=mobile?26:43;
  shadow.mapSize.set(resolution,resolution);
  Object.assign(shadow.camera,{near:1,far:162,left:-size,right:size,top:size,bottom:-size});
  shadow.camera.updateProjectionMatrix();
  shadow.bias=-.00018;shadow.normalBias=mobile?.036:.021;
  for(const [name,o] of Object.entries(names)){
    if(!o.isMesh)continue;
    if(/^(Ridge_|Roads_Outer|Foliage_Hedges|Grass_|Flowers_|Wildflowers|Understory)/.test(name))o.visible=false;
    if(/^(Building_|Bridge_|Detail_|Den_|Home_|Claw_|Vehicle_|Hive_|Market_|Road_)/.test(name))o.castShadow=true;
    o.receiveShadow=true;
  }
  const sample=field(layout,ground);
  const visibleGround=groundMesh(names.Terrain_Valley,sample,grain,mobile,water,layout);
  const walls=cliffs(scene,grain,mobile,layout,names.Terrain_Valley);
  const prepareRocks=rockVisibility(walls,scene.getObjectByName('River_Cobbles'));
  if(layout.nodes.D&&grain)den(scene,layout,names,ground,grain,mobile);
  understory(scene,layout,sample,mobile);
  const sway=meadow(scene,sample,mobile,layout);
  guardrails(scene,layout,ground);
  const wildflowers=alpine(scene,layout,ground);
  let density=1;
  function light(camera,state,t=0){
    sky.position.copy(camera.position);
    const sx=Math.round((state.x-96+cos(state.yaw)*7)*2)/2;
    const sz=Math.round((state.y-64+sin(state.yaw)*7)*2)/2;
    const sy=Math.round(ground(state.x,state.y)*2)/2;
    sun.position.set(sx-41,sy+49,sz+32);sun.target.position.set(sx,sy,sz);
    sway(camera,t,density,state);wildflowers(camera);current(t,state);
  }
  light.render=sunlitView(renderer,scene,sun);
  light.prepareView=(camera,reflection,openings)=>{
    visibleGround(camera,reflection,openings);
    const cast=!reflection&&(shadow.autoUpdate||shadow.needsUpdate);
    prepareRocks(camera,cast?shadow.getFrustum():null,openings);
    sway.prepareView(openings);
  };
  light.setQuality=quality=>{
    density=quality.grass;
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
}
