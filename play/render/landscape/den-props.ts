import type {Ground} from '../../../packages/core/geography.ts';
import * as T from '../../vendor/three.module.min.js';
import {RoundedBoxGeometry} from '../../vendor/RoundedBoxGeometry.js';
import {beveledBox} from '../beveled-box.ts';
import {batchRigid} from '../batch.ts';
import {effects} from '../../gpu/effects.ts';

import {nightstands} from '../../../packages/gameplay/den-layout.ts';
const {PI,sin,cos,abs}=Math;
type Finish=number|T.Material;
type Rotation=[]|[number,number,number];
type Glow=[number,number,number,number];
const defaultLoop:Rotation=[PI/2,0,0];
const group=(parent:T.Object3D,name:string,x=0,y=0,z=0)=>{
  const g=new T.Group();
  g.name=name;g.position.set(x,y,z);parent.add(g);return g;
};
function mesh(g:T.Object3D,geo:T.BufferGeometry,col:Finish,x:number,y:number,z:number,rot?:Rotation){
  const mat=typeof col==='number'?new T.MeshLambertMaterial({color:col}):col;
  const m=new T.Mesh(geo,mat);
  m.position.set(x,y,z);
  if(rot?.length)m.rotation.set(...rot);
  m.receiveShadow=m.castShadow=!(mat instanceof T.MeshBasicMaterial);
  g.add(m);return m;
}
function box(g:T.Object3D,c:Finish,x:number,y:number,z:number,w:number,h:number,d:number,round=.025,rot?:Rotation){
  return mesh(g,beveledBox(w,h,d,round),c,x,y,z,rot);
}
// All beads share one unit sphere. Each rigid batch copies the transformed vertices.
let sphere:T.SphereGeometry|undefined;
function bead(g:T.Object3D,c:Finish,x:number,y:number,z:number,w:number,h=w,d=w,rot?:Rotation){
  return mesh(g,sphere??=new T.SphereGeometry(1,10,7),c,x,y,z,rot).scale.set(w,h,d);
}
function spindle(g:T.Object3D,c:Finish,x:number,y:number,z:number,profile:number[][],n=20){
  return mesh(g,new T.LatheGeometry(profile.map(([r,h])=>new T.Vector2(r,h)),n),c,x,y,z);
}
function loop(g:T.Object3D,c:Finish,x:number,y:number,z:number,r:number,wire:number,rot:Rotation=defaultLoop,count=20){
  return mesh(g,new T.TorusGeometry(r,wire,5,count),c,x,y,z,rot);
}
function tube(g:T.Object3D,c:Finish,points:number[][],thickness:number,segments=16){
  const path=new T.CatmullRomCurve3(points.map(p=>new T.Vector3(...p)));
  return mesh(g,new T.TubeGeometry(path,segments,thickness,6),c,0,0,0);
}
const cocoa=0x512716,walnut=0x8a4020,cedar=0xbc6531,honey=0xffb22a,straw=0xffd775;
const brass=0xe69b48,pewter=0x263637,pine=0x265851,cream=0xffedc6;

// A woven buffalo check. Mip levels are important when the player looks at
// the red intersecting threads from the bright entrance.
function fabric(){
  const width=256,bytes=new Uint8Array(4*width*width);
  const dyes=[[123,33,25],[186,49,32],[232,74,40],[249,185,92],[255,232,179]];
  const fine=(n:number)=>n===12||n===51||n===84||n===109;
  const band=(n:number)=>n>91&&n<102;
  for(let y=0;y<width;y++)for(let x=0;x<width;x++){
    const i=(x+y*width)*4,u=x%128,v=y%128;
    const base=(u<64?1:0)+(v<64?1:0);
    const pigment=band(u)||band(v)?(band(u)&&band(v)?4:3):fine(u)||fine(v)?3:base;
    const weft=1+(x%4<2?.028:-.028)+(y%4<2?.035:-.035);
    for(let k=0;k<3;k++)bytes[i+k]=Math.min(255,dyes[pigment][k]*weft);
    bytes[i+3]=255;
  }
  const tex=new T.DataTexture(bytes,width,width);
  tex.wrapS=tex.wrapT=T.RepeatWrapping;
  tex.magFilter=T.LinearFilter;tex.minFilter=T.LinearMipmapLinearFilter;
  tex.generateMipmaps=true;tex.colorSpace=T.SRGBColorSpace;tex.needsUpdate=true;
  return new T.MeshLambertMaterial({map:tex});
}

function bedding(root:T.Group,land:Ground){
  const g=group(root,'Den_Bed',0,.279,0),plaid=fabric();
  const blanket=mesh(g,new RoundedBoxGeometry(2.95,.34,3.24,6,.156),plaid,0,-.17,0);
  const {position:p,uv}=blanket.geometry.attributes;
  for(let i=0;i<p.count;i++){
    const x=p.getX(i),z=p.getZ(i),h=p.getY(i),edge=Math.max(abs(x)/1.475,abs(z)/1.62);
    const fold=.022*sin(10*x+2*z)+.014*sin(13*z-4*x);
    p.setY(i,h+fold+.06*edge**5+Math.min(0,land(x,z))*(.17-h)*2.9);
    uv.setXY(i,(x+.28*h)/.91,(z+.54*h)/.91);
  }
  blanket.geometry.computeVertexNormals();
  // Corded hem, folded cuff and short fringe at the foot of the roll.
  const curve=Array.from({length:19},(_,i)=>{
    const x=i*.152-1.368;
    return [x,.014*sin(x*9)+.007*sin(6.3*x),1.49-.04*x*x];
  });
  tube(g,plaid,curve,.137,34);
  for(const s of [-1,1]){
    tube(g,0xf1b56c,curve.map(([x,y,z])=>[x,y+.099,z+s*.086]),.021,36);
    tube(g,0xf6b55b,curve.map(([x,y])=>[1.45*s,y-.05,x]),.016,28);
  }
  for(let i=-12;i<=12;i++){
    const x=i*.111,y=-.075+.02*sin(i*1.8);
    tube(g,i%2?cream:brass,[[x,y,1.58],[x,y-.044,1.65],[x+.019*sin(i),y-.115,1.68]],.014,4);
  }
  for(const s of [-1,1]){
    const cushion=group(g,'Den_Pillow',s*.563,.233,-1.288);
    cushion.rotation.set(.45,s*-.122,s*.105);
    box(cushion,0xffdd97,0,0,0,1.19,.37,.98,.18);
    box(cushion,0xffefc7,0,.073,0,1.175,.295,.95,.147);
    for(const edge of [-1,1]){
      tube(cushion,0xd58a54,[[edge*.52,0,-.46],[edge*.59,0,-.36],[edge*.61,0,.31],[edge*.52,0,.46],[0,0,.49]],.022);
    }
    for(const x of [.375,.44])box(cushion,0xb94b31,x*s,.221,0,.033,.007,.68,.003);
  }
  batchRigid(g);
}

// A turned ceramic crock with rolled lip, honey meniscus and a little bee
// relief. The drips sit on the glaze rather than on a transparent overlay.
function crock(g:T.Group,x:number,y:number,z:number,scale:number){
  const pot=group(g,'Den_Honey',x,y,z);pot.scale.setScalar(scale);
  spindle(pot,0xc96a1e,0,0,0,[[.105,0],[.147,.017],[.173,.086],[.168,.211],[.13,.277],[.114,.287],[.114,.315]]);
  for(const h of [.051,.239])loop(pot,straw,0,h,0,.163,.011);
  spindle(pot,cream,0,0,0,[[.117,.286],[.139,.298],[.139,.324],[.122,.333],[.109,.323],[.109,.285]]);
  bead(pot,honey,0,.32,0,.131,.019,.131);
  for(const [a,length] of [[.6,.115],[1.43,.072],[-1.05,.156],[-.6,.026]]){
    const pt=(r:number,h:number):[number,number,number]=>[r*sin(a),.33-h,r*cos(a)];
    tube(pot,honey,[pt(.084,0),pt(.133,.01),pt(.15,.052),pt(.17,length+.046)],.018,8);
    bead(pot,honey,...pt(.17,length+.046),.022,.031,.022);
    bead(pot,0xffe396,...pt(.187,length+.04),.006,.012,.006);
  }
  bead(pot,cream,0,.142,.154,.11,.093,.022);
  bead(pot,cocoa,0,.134,.181,.062,.037,.014);
  for(const s of [-1,1]){
    bead(pot,honey,.019*s,.134,.193,.011,.034,.006);
    bead(pot,0x66c0ba,s*.021,.182,.181,.017,.03,.011,[0,0,-.6*s]);
  }
  const stick=group(pot,'Dipper',.018,.318,.002);stick.rotation.z=-.42;
  spindle(stick,straw,0,0,0,[[.014,0],[.014,.268],[.023,.278],[0,.285]],9);
  for(let i=0;i<5;i++)bead(stick,0xdb8d33,0,.242+i*.022,0,.048,.011,.048);
  return batchRigid(pot);
}

function nightstand(parent:T.Group,[x,z,width,depth,top]:number[],right:boolean){
  const g=group(parent,right?'Den_Cabinet':'Den_Larder',x,top,z);
  const radius=depth*.5;
  for(const a of [-1,1])for(const b of [-1,1]){
    box(g,cocoa,a*(width*.5-.103),-top*.5-.187,b*(radius-.119),.117,top+.132,.117,.02);
  }
  box(g,walnut,0,-.33,0,width-.098,.519,depth-.086,.044);
  for(const i of [0,1]){
    const y=-.236-i*.214;
    box(g,cedar,0,y,radius-.025,width-.17,.183,.048);
    box(g,0x98451d,0,y,radius+.001,width-.236,.12,.023,.01);
    box(g,0xcb7634,0,y,radius+.014,width-.278,.093,.01,.004);
    for(const a of [-1,1])bead(g,brass,a*.077,y,radius+.035,.029);
    tube(g,0xffc36b,[[-.076,y,radius+.045],[-.058,y-.047,radius+.08],[0,y-.058,radius+.082],[.058,y-.047,radius+.08],[.076,y,radius+.045]],.012);
  }
  box(g,cocoa,0,-.12,0,width,.064,depth,.02);
  for(let i=0;i<3;i++)box(g,i===1?0xe19648:0xd4823c,0,-.046,(i-1)*depth/3,width+.04,.092,depth/3,.018);
  if(!right){
    crock(g,-.103,.002,.076,1.27);
    crock(g,.221,.005,-.072,.8);
    for(let k=0;k<3;k++){
      const h=k===1?.183:.08,x=.076+.122*k;
      loop(g,honey,x,h,.304,.078,.014,[],6);
      mesh(g,new T.CylinderGeometry(.071,.071,.046,6),0xcb7019,x,h,.29,[PI/2,0,0]);
    }
  }else{
    const cup=group(g,'Den_Cup',-.254,0,.183);
    spindle(cup,0x389088,0,0,0,[[.084,0],[.115,.017],[.122,.236],[.109,.241],[.102,.2]]);
    loop(cup,cream,0,.24,0,.117,.012);
    loop(cup,cream,0,.044,0,.116,.006);
    loop(cup,pine,-.116,.134,0,.078,.022,[]);
    bead(cup,cocoa,0,.214,0,.11,.008,.11);
    bead(cup,cream,0,.119,.118,.037,.026,.004);
    for(let i=-1.5;i<2;i++)bead(cup,cream,i*.022,.161-i*i*.004,.119,.008,.012,.004);
  }
  batchRigid(g);return g;
}

function lamplight(parent:T.Group){
  const g=group(parent,'Den_Lamp',.176,0,-.05);
  spindle(g,pewter,0,0,0,[[.129,0],[.173,.026],[.167,.062],[.117,.111],[.097,.13],[.097,.166]]);
  loop(g,brass,0,.062,0,.16,.013);
  const candle=new T.MeshBasicMaterial({vertexColors:true});
  const shade=spindle(g,candle,0,0,0,[[.096,.129],[.135,.161],[.134,.208],[.133,.286],[.131,.361],[.127,.455]]);
  const pos=shade.geometry.attributes.position,colors=[];
  for(let i=0;i<pos.count;i++){
    const t=1-Math.abs(.282-pos.getY(i))/.179;
    colors.push(1,.237+.64*t,.023+.36*t*t);
  }
  shade.geometry.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  for(let i=0;i<6;i++){
    const a=(i+.5)*PI/3;
    box(g,pewter,sin(a)*.137,.30,cos(a)*.137,.015,.32,.015,.006);
  }
  spindle(g,pine,0,0,0,[[.11,.448],[.174,.446],[.165,.485],[.06,.553],[.053,.59],[0,.597]]);
  loop(g,brass,0,.478,0,.158,.01);
  loop(g,brass,0,.64,0,.075,.015,[]);
  batchRigid(g);
}

function boughs(root:T.Group){
  const g=group(root,'Den_Roots');
  for(const s of [-1,1]){
    const x=s*2.42;
    tube(g,walnut,[[x,-.32,.72],[x+.18,.65,.83],[x-.12,1.42,.49],[x-.05,2.08,.06],[x*.68,2.49,-.32],[x*.53,2.75,-.69]],.22);
    tube(g,cedar,[[x,.14,.61],[x+.18,.65,.98],[x-.17,1.52,.67],[x-.13,2.1,.21],[x*.72,2.47,-.21]],.038);
    tube(g,walnut,[[x,1.45,.49],[x*.96,1.94,.92],[x*.89,2.22,1.28],[x*.91,2.62,1.49]],.104);
    for(const a of [-1,1]){
      tube(g,cocoa,[[x,.91,.85],[x-.12*a,.45,1.31],[x-.27*a,.11,1.64],[x-.41*a,-.14,2.14]],.123);
    }
  }
  const cord=[[-2.24,2.16,.57],[-1.66,1.995,-.54],[-1.1,2.37,-1.31],[.03,2.194,-1.81],[.96,2.31,-1.4],[1.68,1.935,-.49],[2.36,2.2,.58]];
  tube(g,0x432e24,cord,.016,54);
  const path=new T.CatmullRomCurve3(cord.map(p=>new T.Vector3(...p)));
  const lamps=group(root,'Den_Lights');
  const halos:Glow[]=[];
  for(let i=0;i<=18;i++){
    const {x,y,z}=path.getPointAt(i/18);
    const stem=.058+(i%4)*.023;
    box(g,pewter,x,y-stem/2,z,.046,stem,.046,.008);
    const c=[0xffb85a,0xffdb72,0xff8940,0xffefb1][i%4];
    bead(lamps,new T.MeshBasicMaterial({color:c}),x,y-stem-.045,z,.047,.064,.047);
    halos.push([x,y-stem-.045,z,.53]);
  }
  batchRigid(lamps);batchRigid(g);
  return halos;
}

// Draw the entire garland's feathered bloom in one additive batch. Avoid
// adding point lights to the rest of the valley's lighting calculations.
function halos(root:T.Group,lights:Glow[]){
  const geometry=new T.BufferGeometry(),pos:number[]=[],uv:number[]=[],sizes:number[]=[],indices:number[]=[];
  lights.forEach(([x,y,z,r],i)=>{
    for(const [u,v] of [[-1,-1],[1,-1],[1,1],[-1,1]]){
      pos.push(x,y,z);uv.push(u,v);sizes.push(r);
    }
    const a=i*4;
    indices.push(a,a+1,a+2,a,a+2,a+3);
  });
  for(const [name,data,n] of [['position',pos,3],['uv',uv,2],['size',sizes,1]] as const)geometry.setAttribute(name,new T.Float32BufferAttribute(data,n));
  geometry.setIndex(indices);
  const mat=effects?effects.denGlow():new T.ShaderMaterial({
    vertexShader:`attribute float size;
      varying vec2 v;
      void main(){
        v=uv;
        vec4 q=modelViewMatrix*vec4(position,1.);
        q.xy+=uv*size*.5;q.z+=.065;
        gl_Position=projectionMatrix*q;
      }`,
    fragmentShader:`varying vec2 v;
      void main(){
        float fade=pow(max(0.,1.-length(v)),3.);
        gl_FragColor=vec4(1.,.53,.13,.62*fade);
      }`,
    transparent:true,blending:T.AdditiveBlending,depthWrite:false
  });
  const bloom=new T.Mesh(geometry,mat);bloom.name='Den_Glow';root.add(bloom);
}

// Bake in a local warm bounce and the contact shadows beneath the crockery.
// Reuse the valley grain tile and avoid adding lights to the scene.
function lampBounce(root:T.Group,origin:T.Vector3,grain:T.Texture){
  root.traverse(node=>{
    if(!(node instanceof T.Mesh)||!(node.material instanceof T.MeshLambertMaterial))return;
    const m=node.material;
    m.customProgramCacheKey=()=> 'den-furnish';
    m.onBeforeCompile=s=>{
      s.uniforms.denOrigin={value:origin};
      s.uniforms.denGrain={value:grain};
      const vary='varying vec3 denPoint; varying vec3 denNormal;\n';
      s.vertexShader='uniform vec3 denOrigin;\n'+vary+s.vertexShader.replace('#include <begin_vertex>',`
        #include <begin_vertex>
        denPoint=(modelMatrix*vec4(position,1.)).xyz-denOrigin;
        denNormal=normalize(mat3(modelMatrix)*normal);
      `);
      s.fragmentShader='uniform sampler2D denGrain;\n'+vary+s.fragmentShader.replace('#include <color_fragment>',`
        #include <color_fragment>
        vec3 p=denPoint;
        vec3 ray=vec3(2.316,1.19,-.48)-p;
        float warm=max(0.,dot(normalize(denNormal),normalize(ray)))/(1.+4.*dot(ray,ray));
        float fleck=texture2D(denGrain,vec2(p.x*.36+p.z*.14,p.y*2.23+p.z*1.74)).g;
        diffuseColor.rgb*=.8+.4*fleck;
        if(abs(p.x)>1.49 && abs(p.z+.42)<.47 && abs(p.y-(p.x>0. ? .89 : .96))<.002){
          float d=p.x>0. ?
            min(length(p.xz-vec2(1.886,-.247))-.102,length(p.xz-vec2(2.316,-.48))-.16) :
            min(length(p.xz-vec2(-2.063,-.304))-.17,length(p.xz-vec2(-1.739,-.452))-.106);
          diffuseColor.rgb*=.19+.81*smoothstep(-.015,.13,d);
        }
        totalEmissiveRadiance+=diffuseColor.rgb*(vec3(.19,.108,.058)+vec3(1.76,.89,.24)*warm);
      `);
    };
  });
}

export function furnishDen(cave:T.Mesh,land:Ground,grain:T.Texture|null){
  const lod=new T.LOD(),root=new T.Group();
  lod.name='Den_Furniture';cave.add(lod);lod.addLevel(root,0);lod.addLevel(new T.Group(),45);
  bedding(root,land);
  nightstand(root,nightstands[0],false);
  lamplight(nightstand(root,nightstands[1],true));
  const lights=boughs(root);
  lights.push([2.316,1.19,-.48,1.45]);
  halos(root,lights);
  if(grain)lampBounce(root,cave.position,grain);
}
