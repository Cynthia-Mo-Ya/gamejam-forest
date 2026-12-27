import type {Valley} from '../../data/valley.ts';
import {random} from '../random.ts';
import type {Point} from '../../../packages/core/math.ts';
import type {Water} from '../../gpu/river.ts';
import {effects} from '../../gpu/effects.ts';
import {waterLevel} from '../../../packages/gameplay/travel.ts';
import * as T from '../../vendor/three.module.min.js';

// One tile of periodic, band-limited noise shared by stone and soil.
// The channels hold independent scales, so a sample costs one filtered texture read.
export function weathering() {
  const next=random(2974);
  const n = 512, bytes = new Uint8Array(n*n*4);
  const layers = Array.from({length:8},(_,i)=>{
    const m = 4<<i, mask=m-1;
    const grid = Float32Array.from({length:m*m},next);
    return (x:number,z:number)=>{
      const a=x*m/n,b=z*m/n,i=a|0,j=b|0;
      let u=a-i,v=b-j;u*=u*(3-2*u);v*=v*(3-2*v);
      const r=(i+1)&mask,k=((j+1)&mask)*m;
      return (grid[j*m+i]*(1-u)+grid[j*m+r]*u)*(1-v)+(grid[k+i]*(1-u)+grid[k+r]*u)*v;
    };
  });
  const v = new Float32Array(8);
  for(let y=0,i=0;y<n;y++)for(let x=0;x<n;x++){
    for(let j=0;j<8;j++)v[j]=layers[j](x,y);
    bytes[i++]=255*(v[0]*.41+v[1]*.26+v[2]*.16+v[3]*.1+v[4]*.05+v[5]*.02);
    bytes[i++]=255*(v[2]*.4+v[3]*.26+v[4]*.17+v[5]*.1+v[6]*.05+v[7]*.02);
    bytes[i++]=255*(v[5]*.41+v[6]*.31+v[7]*.28);
    bytes[i++]=255*v[7];
  }
  const tex=new T.DataTexture(bytes,n,n,T.RGBAFormat);
  tex.wrapS=tex.wrapT=T.RepeatWrapping;tex.generateMipmaps=true;
  tex.minFilter=T.LinearMipMapLinearFilter;tex.magFilter=T.LinearFilter;tex.needsUpdate=true;
  return tex;
}

// Paint broad, stacked cumulus shapes once. Their azimuth follows the camera
// but the profile stays anchored to the horizon through changes in pitch.
function cloudStrip(){
  if(typeof document==='undefined')return null;
  const canvas=document.createElement('canvas');
  canvas.height=512;
  const w=canvas.width=3072,c=canvas.getContext('2d');
  if(!c)return null;
  const next=random(37);
  for(let i=0;i<16;i++){
    const x=w*(i+next()*.52)/16,y=438-next()*211;
    const width=69+next()*156, height=width*(.17+.28*next());
    const parts=[];
    for(let j=-4;j<=4;j++){
      const scale=1-Math.abs(j)/5;
      parts.push([width*j*.205,height*(.06+next()*.19)*scale,
        width*(.084+next()*.14)*(.46+scale), height*(.55+next()*.65)*scale]);
    }
    for(const offset of [-w,0,w]){
      if(x+offset+width*1.25<0||x+offset-width*1.25>w)continue;
      c.save();c.translate(x+offset,y);
      c.globalAlpha=.76;
      for(let layer=0;layer<3;layer++){
        const paint=c.createLinearGradient(0,-height,0,height*.08);
        paint.addColorStop(0,'#fff9ea');
        paint.addColorStop(1,['#fff3de','#f8e9d4','#c2cfe2'][layer]);
        c.fillStyle=paint;
        c.beginPath();
        for(const [u,v,r,ry] of parts){
          const a=u-layer*.022*width,b=-v*.65+layer*height*.037;
          c.moveTo(a+r,b);c.ellipse(a,b,r,ry*(1-layer*.22),0,Math.PI,Math.PI*2);
        }
        c.moveTo(width*1.05,0);
        c.ellipse(0,0,width*1.05,height*.1,0,0,Math.PI*2);
        c.fill();
      }
      c.fillStyle='#fff2dd';c.globalAlpha=.71;
      for(let j=0;j<3;j++){
        c.beginPath();c.ellipse(width*(next()-.5)*2,height*(.14+j*.066),width*(.14+next()*.21),1.8,0,0,Math.PI*2);c.fill();
      }
      c.restore();
    }
  }
  const map=new T.CanvasTexture(canvas);map.colorSpace=T.SRGBColorSpace;
  map.wrapS=T.RepeatWrapping;return map;
}
export function summerSky(scene:T.Scene){
  const sky=new T.Mesh(new T.SphereGeometry(250,40,20),effects?effects.sky(cloudStrip()??new T.Texture()):new T.ShaderMaterial({
    uniforms:{clouds:{value:cloudStrip()}},side:T.BackSide,depthWrite:false,
    vertexShader:`varying vec3 ray;
      void main(){ray=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`
    varying vec3 ray;
    uniform sampler2D clouds;
    void main(){
      vec3 d=normalize(ray);
      float h=max(.0,d.y);
      vec3 sun=normalize(vec3(-41.,49.,32.));
      float light=max(dot(sun,d),.0);
      vec3 col=mix(vec3(1.,.845,.61),vec3(.21,.55,.795),smoothstep(-.08,.41,h));
      col=mix(col,vec3(.062,.284,.564),smoothstep(.25,1.,h));
      vec2 uv=vec2(.5+atan(d.z,d.x)*.159154943,asin(h)*.94);
      vec4 cloud=texture2D(clouds,uv);
      col=mix(col,cloud.rgb,cloud.a*smoothstep(.055,.22,h)*(1.-smoothstep(.82,.98,h)));
      col+=vec3(1.,.83,.52)*(.28*pow(light,5.)+.47*pow(light,42.)+1.4*smoothstep(.994,.996,light));
      gl_FragColor=vec4(col,1.);
      #include <colorspace_fragment>
    }`
  }));
  sky.name='SummerSky';
  sky.renderOrder=90;
  scene.add(sky);
  return sky;
}

// Render a single translucent ribbon over the stone and sand geometry.
export function river(scene:T.Scene,layout:Valley,model:T.Object3D|undefined,water:Water|null){
  if(!model||!water)return ()=>{};
  model.visible=false;
  const g=new T.BufferGeometry(),pos=[],uv=[],idx=[];
  for(const [i,[x,y]] of layout.river_axis.entries()){
    for(let s of [-1,1]){
      pos.push(x-96+7.18*s,waterLevel,y-64);uv.push(7.18*s,y);
    }
    const j=i*2;
    if(i)idx.push(j-2,j,j-1,j-1,j,j+1);
  }
  g.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  g.setIndex(idx);g.computeVertexNormals();
  const m=new T.MeshLambertMaterial({transparent:true,depthWrite:false});
  const feet={value:new T.Vector2()};
  const wake=Array.from({length:3},()=>new T.Vector3(0,0,-2));
  m.customProgramCacheKey=()=> 'shallow-current';
  m.onBeforeCompile=shader=>{
    Object.assign(shader.uniforms,water,{wake:{value:wake},feet});
    const vary='varying vec2 riverUv; varying vec2 riverPoint;\n';
    shader.vertexShader=vary+shader.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      vec4 waterPoint=vec4(position,1.);
      #ifdef USE_INSTANCING
        waterPoint=instanceMatrix*waterPoint;
      #endif
      riverPoint=(modelMatrix*waterPoint).xz+vec2(96.,64.);
      riverUv=vec2(uv.x,riverPoint.y);`);
    shader.fragmentShader=vary+`
      uniform float riverTime;
      uniform sampler2D grain,shore;
      uniform vec3 wake[3];
      uniform vec2 feet,shallow;
      uniform vec3 shoreRect;
    `+shader.fragmentShader.replace('#include <color_fragment>',`
      vec2 p=riverUv;
      vec3 eye=inverseTransformDirection(normalize(vViewPosition),viewMatrix);
      float ford=1.-smoothstep(0.,4.,abs(p.y-shallow.x)-shallow.y);
      float depth=max(0.,(1.56-.74*ford)*(1.-smoothstep(5.4,8.,abs(p.x)))-.7);
      float t=riverTime;
      vec2 uv=(riverPoint-vec2(shoreRect.x,0.))/shoreRect.yz;
      vec2 drift=vec2(p.x,p.y-t*.46);
      vec3 a=texture2D(grain,drift*vec2(.098,.064)).rgb;
      vec3 b=texture2D(grain,p*vec2(.056,.145)+vec2(t*.008,-t*.042)+.065*a.rg).rgb;
      vec2 slope=(a.rg-.5)*.28+(b.gr-.5)*.23;
      float swash=texture2D(shore,uv-.0016*slope).g;
      float current=sin(5.2*drift.x+5.7*a.r+1.8*b.r+1.4*drift.y);
      slope.x+=.012*current;
      float froth=0.;
      for(int i=0;i<3;i++){
        float age=t-wake[i].z;
        if(age<0. || age>1.1)continue;
        vec2 delta=riverPoint-mix(wake[i].xy,feet,.82);
        float d=length(delta);
        float band=d-.2-age*2.2+.14*slope.x;
        float wave=exp(-abs(band)*10.)*(1.-smoothstep(.33,1.1,age));
        slope+=delta/max(.1,d)*wave*.32*sin(23.*band);
        froth+=wave*(.27+.66*b.g);
      }
      // The same surface is flat on the river and curved on airborne drops.
      vec3 waterNormal=inverseTransformDirection(normalize(vNormal),viewMatrix);
      float fresnel=pow(1.-clamp(dot(eye,waterNormal),.0,1.),3.);
      float deep=smoothstep(.015,.88,depth+.23*(a.r-.5)+.14*(b.g-.5));
      float travel=clamp(.13+.71*deep+.13*(a.r-.5)-.22*swash,0.,1.);
      vec3 shallow=vec3(.086,.515,.606);
      vec3 body=mix(shallow,vec3(.006,.239,.39),travel);
      body*=.96+.27*(a.r-.5)+.22*(b.r-.5)+.029*current;
      diffuseColor.rgb=body;
      // Shallow water transmits the actual bottom, with more reflected skylight
      // in low-angle views. Let submerged boulders show through at their rims.
      diffuseColor.a=clamp(.305+.375*deep+.24*fresnel-.115*swash,.17,.95);
    `).replace('#include <opaque_fragment>',`
      vec3 refl=reflect(-eye,normalize(waterNormal+vec3(slope.x,0.,slope.y)));
      float skyWeight=smoothstep(.015,.52,refl.y);
      vec3 horizon=mix(vec3(.106,.178,.149),vec3(.44,.695,.836),skyWeight);
      outgoingLight=mix(outgoingLight,horizon,.045+.31*fresnel);
      float shine=pow(max(.0,dot(refl,normalize(vec3(-41.,49.,32.)))),128.);
      float cap=abs(slope.y+.37*slope.x)+.021*current;
      float glitter=smoothstep(.096,.165,cap)*(.24+fresnel*.59);
      glitter+=.18*smoothstep(.60,.71,b.g)*smoothstep(.45,.59,a.g);
      float contact=1.-smoothstep(.008,.15,abs(swash-.43+.33*(a.g-.5)));
      float rim=(1.-smoothstep(.01,.075,depth+.126*(a.g-.5)))*smoothstep(.3,.67,b.r);
      float flow=clamp(contact*.29*smoothstep(.35,.65,b.g)+rim*.24+.66*froth+glitter,0.,.86);
      outgoingLight=mix(outgoingLight,vec3(.76,.955,.935),flow)+vec3(1.,.874,.621)*shine*.61;
      diffuseColor.a=mix(diffuseColor.a,.96,flow);
      #include <opaque_fragment>`);
  };
  const surface=new T.Mesh(g,effects?effects.current(m,water,wake,feet):m);surface.name='River_Current';surface.receiveShadow=true;
  scene.add(surface);
  let next=0;
  return (time:number,state:Point&{wading?:number})=>{
    water.riverTime.value=time;
    if(!state?.wading)return;
    feet.value.set(state.x,state.y);
    const last=wake[(next+2)%3];
    if(Math.hypot(last.x-state.x,last.y-state.y)>.82 && time-last.z>.38){
      wake[next].set(state.x,state.y,time);next=(next+1)%3;
    }
  };
}
