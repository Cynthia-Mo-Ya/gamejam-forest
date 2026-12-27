import type {ShopRoom} from './shop-kit.ts';
import * as T from '../../vendor/three.module.min.js';
import {petStalls} from './pet-display.ts';
import {petCatalog} from '../../../packages/gameplay/pet-catalog.ts';

const walnut=0x875539,oak=0xb77b4c,base=0x553321,brass=0xe5ac62;
const linen=0xf7e7c7,sage=0x799784,moss=0x4b6c60,clay=0xbb7357;
const sideBeds=[[-5.68,6,2.83,clay],[5.69,8.79,1.71,sage]];
const turn=(profile:number[][],steps=32)=>new T.LatheGeometry(profile.map(([x,y])=>new T.Vector2(x,y)),steps);

// Revolve a folded fabric profile, then dip the front of the bolster to
// expose paws. The centre stays flat at the height used by the idle clips.
function bolster(profile:number[][]){
  const geo=turn(profile,40),p=geo.attributes.position;
  for(let i=0;i<p.count;i++){
    const back=(1+p.getZ(i))*.5;
    p.setY(i,p.getY(i)+back*.50*(p.getY(i)+.221));
  }
  geo.computeVertexNormals();
  return geo;
}
const mat=turn([[0,-.22],[.76,-.218],[.83,-.15],[.8,-.05],[.7,-.012],[.58,0],[0,0]],40);
const rim=bolster([[.63,-.12],[.69,-.204],[.83,-.221],[.94,-.20],[.993,-.13],
  [1,-.064],[.978,-.007],[.923,.038],[.837,.052],[.761,.031],[.703,-.017],[.63,-.12]]);
const piping=bolster([[.91,.062],[.889,.057],[.885,.038],[.913,.031],[.932,.049],[.91,.062]]);

function bed(r:ShopRoom,x:number,z:number,h:number,w:number,d:number,color:number){
  for(const [shape,tint] of [[mat,linen],[rim,color],[piping,linen]] as const){
    const mesh=r.add(tint,x,z,h,w/2,1,d/2);
    mesh.geometry=shape;
  }
}

// All bolsters share one woven texture and draw call. Across the lathe
// profile the inner fold is dark, with topstitching just under the piping.
function upholstery(r:ShopRoom){
  if(typeof document==='undefined')return;
  const c=document.createElement('canvas');
  c.width=1024;c.height=128;
  const ctx=c.getContext('2d')!,fold=ctx.createLinearGradient(0,0,0,128);
  for(const [t,color] of [[0,'#886956'],[.18,'#fffaf0'],[.35,'#e5d7cb'],[.5,'#fffefa'],
    [.64,'#f2e8e0'],[.76,'#9c8272'],[1,'#776052']] as const)fold.addColorStop(t,color);
  ctx.fillStyle=fold;ctx.fillRect(0,0,1024,128);
  ctx.fillStyle='#64472f0f';
  for(let x=0;x<1024;x+=3)ctx.fillRect(x,0,1,128);
  for(let y=0;y<128;y+=4)ctx.fillRect(0,y,1024,1);
  for(let x=0;x<1024;x+=16){
    ctx.fillStyle='#503923a0';ctx.fillRect(x,52,9,3);
    ctx.fillStyle='#fffcdf';ctx.fillRect(x,51,9,2);
  }
  const shells=r.g.children.filter((m):m is T.Mesh<T.BufferGeometry,T.MeshLambertMaterial>=>
    m instanceof T.Mesh&&m.geometry===rim&&m.material instanceof T.MeshLambertMaterial);
  const map=new T.CanvasTexture(c);map.colorSpace=T.SRGBColorSpace;map.anisotropy=4;
  const batch=new T.InstancedMesh(rim,new T.MeshLambertMaterial({map}),shells.length);
  shells.forEach((m,i)=>{
    m.updateMatrix();batch.setMatrixAt(i,m.matrix);batch.setColorAt(i,m.material.color);
    r.g.remove(m);
  });
  batch.receiveShadow=true;r.g.add(batch);
}

// Paint plank grain and the light falloff under the eaves on a single sheet.
// The routed wood trim, posts and drawer pulls sit in front of it.
function lining(r:ShopRoom){
  r.add(linen,0,11.66,1.8,12,2.6,.06);
  if(typeof document==='undefined')return;
  const c=document.createElement('canvas');
  c.width=1536;c.height=336;
  const ctx=c.getContext('2d')!;
  ctx.fillStyle='#dfc3a0';ctx.fillRect(0,0,c.width,c.height);
  for(let x=0;x<c.width;x+=48){
    ctx.fillStyle='#79513255';ctx.fillRect(x,0,1,336);
    ctx.fillStyle='#fff3d370';ctx.fillRect(x+1,0,2,336);
    for(let i=3;i<48;i+=2){
      ctx.strokeStyle=i%3?'#7c44220e':'#fff4cd23';
      ctx.beginPath();
      for(let y=0;y<=340;y+=5){
        ctx.lineTo(x+i+1.3*Math.sin(y*.039+x)+.55*Math.cos(y*.051+i),y);
      }
      ctx.stroke();
    }
  }
  for(let x=0;x<c.width;x+=384){
    const light=ctx.createRadialGradient(x+192,146,36,x+192,153,216);
    light.addColorStop(0,'#fff4d699');light.addColorStop(.6,'#fff0cc4a');
    light.addColorStop(1,'#63331675');
    ctx.fillStyle=light;ctx.fillRect(x,0,384,336);
  }
  const map=new T.CanvasTexture(c);map.colorSpace=T.SRGBColorSpace;
  const mesh=new T.Mesh(new T.PlaneGeometry(12,2.60),new T.MeshLambertMaterial({map}));
  mesh.rotation.y=Math.PI;mesh.position.set(...r.at(0,11.625,1.8));r.g.add(mesh);
}

function kennels(r:ShopRoom){
  lining(r);
  r.add(base,0,11.22,.065,11.84,.13,1.34);
  r.add(walnut,0,11.25,.276,11.98,.38,1.39);
  r.round(oak,0,11.19,.457,12,.106,1.53,.028);
  r.add(base,0,10.465,.398,11.98,.032,.042);
  for(const u of [-5.93,-3,0,3,5.93]){
    r.round(walnut,u,11.41,1.54,.144,2.08,.405,.02);
    r.add(oak,u,11.20,1.56,.074,2.1,.028);
    r.add(base,u,11.41,.592,.19,.164,.448);
  }
  for(const {id,name} of petCatalog){
    const {u,seat}=petStalls[id];
    // A small enamel nameplate between the two brass drawer knobs.
    r.round(base,u,10.534,.243,2.92,.302,.088,.018);
    r.round(oak,u,10.507,.243,2.87,.269,.072,.015);
    r.add(walnut,u,10.461,.243,2.69,.18,.022);
    r.round(base,u,10.442,.25,1.38,.366,.05,.022);
    r.sign(name,u,10.414,.25,1.326,.325,0x533829,0xffe7b6);
    for(const s of [-1,1]){
      r.cyl(base,u+s*1.03,10.451,.24,.066,.028,'v');
      r.cyl(brass,u+s*1.03,10.431,.24,.044,.048,'v',.047,14);
      const x=u+s*.75;
      // Four adjoining shallow gables clear the floating price cards.
      for(const [tint,v,h,high,depth] of [[walnut,11.41,2.798,.15,.46],[oak,11.174,2.829,.071,.035],
        [brass,11.177,2.741,.021,.029]]){
        r.add(tint,x,v,h,1.589,high,depth).rotation.z=-s*.326;
      }
    }
    const raised=id==='Maodie';
    if(raised)r.round(walnut,u,11.035,.61,1.94,.2,1.015,.082);
    bed(r,u,11.032,seat,2.33,1.18,raised?clay:sage);
  }
}

// A hollow pine den, with a real arched entrance facing the aisle.
function den(r:ShopRoom){
  const x=5.77,z=5.26;
  const face=new T.Shape();
  face.moveTo(-.69,0);face.lineTo(-.69,.8);face.lineTo(0,1.135);
  face.lineTo(.69,.8);face.lineTo(.69,0);face.lineTo(.35,0);
  face.absarc(0,.344,.35,0,Math.PI,false);face.lineTo(-.35,0);face.closePath();
  const door=r.add(oak,x-.632,z,.306,1,1,1);
  door.geometry=new T.ExtrudeGeometry(face,{depth:.062,bevelThickness:.009,bevelSize:.009,
    bevelSegments:2,curveSegments:14});
  door.rotation.y=-Math.PI/2;
  r.add(base,x+.59,z,.74,.095,.88,1.34);
  r.round(moss,x-.061,z,.358,1.18,.115,1.29,.054);
  r.round(sage,x-.135,z,.432,.974,.086,.887,.04);
  const arch=r.add(linen,x-.716,z,.65,1,1,1);
  arch.geometry=new T.TorusGeometry(.38,.04,8,24,Math.PI);
  arch.rotation.y=-Math.PI/2;
  for(const s of [-1,1]){
    r.cyl(linen,x-.716,z+s*.38,.48,.04,.34,'h',.04,10);
    for(const h of [.418,.619,.821]){
      r.add(walnut,x-.695,z+s*.55,h,.006,.009,.267);
    }
    for(let i=0;i<4;i++)r.round(i%2?oak:walnut,x,z+s*.636,.41+i*.2,1.265,.199,.102,.012);
    r.add(moss,x,z+s*.379,1.269,1.51,.085,.873).rotation.x=s*.46;
    r.add(sage,x-.76,z+s*.379,1.269,.045,.092,.88).rotation.x=s*.46;
    for(let i=1;i<4;i++)r.add(sage,x,z+s*.19*i,1.503-i*.094,1.495,.037,.048).rotation.x=s*.46;
  }
  r.cyl(sage,x,z,1.456,.052,1.574,'u',.052,16);
  r.ring(brass,x-.714,z,1.185,.069,.015,'u');
  r.cyl(base,x-.707,z,1.185,.062,.024,'u',.062,18);
  r.add(brass,x-.723,z,1.185,.012,.016,.135);
  r.add(brass,x-.723,z,1.185,.012,.135,.016);
}

class SisalCoil extends T.Curve<T.Vector3>{
  constructor(){super()}
  override getPoint(t:number,out=new T.Vector3()){
    return out.set(.137*Math.cos(t*48*Math.PI),t*1.23,.137*Math.sin(t*48*Math.PI));
  }
}

function catTree(r:ShopRoom){
  const x=5.82,z=6.793;
  r.cyl(walnut,x,z,1.003,.145,1.42,'h',.145,20);
  // A continuous length of sisal rope wound around the post.
  const coil=new SisalCoil();
  const rope=r.add(0xe7c796,x,z,.406,1,1,1);
  rope.geometry=new T.TubeGeometry(coil,384,.025,6,false);
  for(const h of [.35,1.685])r.cyl(brass,x,z,h,.18,.078,'h',.18,24);
  r.cyl(walnut,x,z,1.742,.716,.109,'h',.716,40);
  r.cyl(linen,x,z,1.831,.692,.112,'h',.665,40);
  r.ring(sage,x,z,1.876,.598,.094,'h');
  r.cyl(linen,x-.51,z+.098,1.392,.012,.6);
  r.orb(clay,x-.51,z+.098,1.013,.113).geometry=new T.SphereGeometry(1,20,12);
  r.ring(linen,x-.51,z+.098,1.013,.111,.01,'h');
}

const dish=turn([[0,0],[.276,0],[.308,.02],[.279,.162],[.267,.188],[.24,.19],
  [.226,.173],[.20,.053],[0,.04]],36);
function bowls(r:ShopRoom){
  for(const s of [-1,1])r.round(walnut,-5.69,8.79+s*.59,.39,1.25,.22,.12,.024);
  r.round(oak,-5.69,8.79,.511,1.46,.125,1.64,.061);
  for(const s of [-1,1]){
    const x=-5.69+s*.228,z=8.79+s*.373;
    const bowl=r.add(s>0?sage:clay,x,z,.572,1.27,1.2,1.27);
    bowl.geometry=dish;
    r.ring(linen,x,z,.796,.321,.019,'h');
    r.cyl(s>0?0x91c6c0:base,x,z,.725,.283,.017,'h',.283,32);
    if(s>0){
      r.orb(linen,x+.117,z-.092,.736,.068,.005,.018);
      r.orb(linen,x+.13,z-.032,.736,.026,.005,.011);
    }else for(let i=0;i<22;i++){
      const d=.051*Math.sqrt(i);
      r.orb(i%3?walnut:oak,x+d*Math.cos(i*2.4),z+d*Math.sin(i*2.4),.807-d*.18,.062,.054,.056);
    }
  }
}

function pillow(r:ShopRoom){
  // Round the rectangular pillow into plump corners and sew the seam
  // along its outer profile, including the tilt against the side bolster.
  const puff=(x:number)=>Math.sign(x)*Math.pow(Math.abs(x),.56);
  const cloth=new T.SphereGeometry(1,40,24),p=cloth.attributes.position,loop=[];
  for(let i=0;i<p.count;i++){
    const y=.346*puff(p.getY(i)),z=.71*puff(p.getZ(i));
    const tuck=Math.exp(-96*(y*y+(Math.abs(z)-.442)**2));
    p.setXYZ(i,(.221-.053*tuck)*puff(p.getX(i)),y,z);
  }
  cloth.computeVertexNormals();
  for(let i=0;i<48;i++){
    const a=i*Math.PI/24;
    loop.push(new T.Vector3(0,.346*puff(Math.sin(a)),.71*puff(Math.cos(a))));
  }
  const seam=new T.TubeGeometry(new T.CatmullRomCurve3(loop,true),60,.018,6,true);
  for(const [shape,tint] of [[cloth,linen],[seam,sage]] as const){
    const part=r.add(tint,-6.014,6.14,.815,1,1,1);
    part.geometry=shape;
    part.rotation.z=.45;
  }
  for(const s of [-1,1])r.orb(0xd1b88d,-5.854,6.14+s*.442,.893,.022,.033,.033);
}

function sides(r:ShopRoom){
  for(const s of [-1,1]){
    for(const [u,v,w,d] of [[5.68,6,1.94,3.35],[5.69,8.79,1.9,1.86]]){
      r.add(base,s*u,v,.055,w-.22,.11,d-.22);
      r.round(walnut,s*u,v,.167,w-.07,.16,d-.07,.029);
      r.round(oak,s*u,v,.249,w,.1,d,.035);
    }
  }
  den(r);catTree(r);bowls(r);pillow(r);
  for(const [u,v,d,tint] of sideBeds)bed(r,u,v,.52,1.805,d,tint);
  // A ball of yarn for the cat, with a loose loop on the cushion.
  const x=5.69,v=8.79;
  const ball=r.orb(clay,x,v,.728,.21);
  ball.geometry=new T.SphereGeometry(1,24,16);
  for(let i=-3;i<=3;i++){
    const strand=r.ring(i%2?0xd59b75:clay,x+i*.032,v,.728,Math.sqrt(.21**2-(i*.032)**2),.013,'u');
    strand.rotateX(.38);strand.rotateY(.21);
  }
  r.ring(clay,x-.205,v+.302,.543,.147,.013,'h');
}

// The props don't cast into the outdoor shadow map. Pack all soft contacts
// into one layer, keeping the gradients below paws and under the bedding.
function shadows(r:ShopRoom){
  if(typeof document==='undefined')return;
  const c=document.createElement('canvas');
  c.width=c.height=96;
  const ctx=c.getContext('2d')!,fade=ctx.createRadialGradient(48,48,0,48,48,48);
  fade.addColorStop(0,'#33190fcc');fade.addColorStop(.48,'#39180483');fade.addColorStop(1,'#301f1900');
  ctx.fillStyle=fade;ctx.fillRect(0,0,96,96);
  const positions:number[]=[],uv:number[]=[],indices:number[]=[];
  function spot(u:number,v:number,h:number,w:number,d:number){
    const n=positions.length/3;
    for(const [x,y] of [[-1,-1],[-1,1],[1,1],[1,-1]]){
      positions.push(...r.at(u+x*w/2,v+y*d/2,h+.003));
      uv.push((x+1)/2,(y+1)/2);
    }
    indices.push(n,n+1,n+2,n,n+2,n+3);
  }
  for(const {u,v,seat} of Object.values(petStalls)){
    spot(u,11.032,.51,2.92,1.48);
    spot(u,v,seat,1.33,.685);
  }
  for(const [u,v,d] of sideBeds)spot(u,v,.299,2.2,d+.42);
  spot(-6.014,6.14,.52,.955,2.19);
  spot(5.69,8.79,.52,.664,1.33);
  for(const s of [-1,1])spot(-5.69+s*.228,8.79+s*.373,.574,1,1);
  spot(5.82,6.793,.299,.861,.861);
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));geo.setIndex(indices);
  const map=new T.CanvasTexture(c);map.colorSpace=T.SRGBColorSpace;
  r.g.add(new T.Mesh(geo,new T.MeshBasicMaterial({map,transparent:true,depthWrite:false})));
}

export function petShop(r:ShopRoom){
  kennels(r);
  sides(r);
  upholstery(r);
  shadows(r);
}
