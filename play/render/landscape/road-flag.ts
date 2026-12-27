import type {PostLevel,RoadBatch} from './roadside-batch.ts';
type Staff=Pick<RoadBatch,'face'>;
import * as T from '../../vendor/three.module.min.js';

const {PI,sin,cos,abs,hypot}=Math;
const tau=2*PI, span=2.36, notch=.38, hoist=.15, binding=.128, eye=.212, center=2.81;
const brass=0xe89939, gold=0xffce66, bronze=0x885026, iron=0x483630;

// All fittings stay in the roadside batch. The two links pass through the
// reinforced eyelets and around the shaft at the original fastening heights.
function staff(batch:Staff,x:number,z:number,h:number){
  const n=12;
  function turn(profile:PostLevel[]){
    const point=(i:number,[y,r]:PostLevel)=>[x+r*cos(tau*i/n),h+y,z+r*sin(tau*i/n)];
    for(let j=1;j<profile.length;j++){
      const a=profile[j-1],b=profile[j],wood=b[3];
      for(let i=0;i<n;i++){
        const u=520+i*41;
        const uv=wood?[[u,503],[u,265],[u+41,265],[u+41,503]]:undefined;
        batch.face([point(i,a),point(i,b),point(i+1,b),point(i+1,a)],b[2]!,uv);
      }
    }
  }
  turn([[-.17,.147],[.194,.149,iron],[.223,.15,bronze],[.25,.143,brass],
    [.42,.127,0xd2b896,true],[.635,.126,0xffe4ae],[.915,.125,0xffdeac,true],[1.14,.124,0xffe4ae],
    [3.323,.105,0xffe3be,true],[3.336,.14,iron],[3.367,.142,brass],[3.384,.129,gold],
    [3.395,.079,bronze],[3.42,.073,brass],[3.465,.092,brass],[3.51,.065,gold],[3.535,0,0xffeda5]]);
  for(const y of [2.37,3.26]){
    turn([[y-.065,.108],[y-.052,.136,bronze],[y-.038,.14,gold],[y+.036,.14,iron],
      [y+.05,.14,brass],[y+.062,.108,gold]]);
    const rim=(i:number,r:number,d:number)=>[x+eye+r*cos(i*tau/n),h+y+r*sin(i*tau/n),z+d];
    const link=(i:number,j:number)=>{
      const a=tau*i/n,b=tau*j/6,r=.174+.014*cos(b);
      return [x+.04+r*cos(a),h+y+.014*sin(b),z+r*sin(a)];
    };
    for(let i=0;i<n;i++){
      const k=i+1;
      for(const side of [-1,1]){
        const d=.009*side;
        batch.face([rim(i,.048,d),rim(k,.048,d),rim(k,.028,d),rim(i,.028,d)],i<6?gold:brass);
        batch.face([rim(i,.048,d),rim(k,.048,d),rim(k,.048,0),rim(i,.048,0)],bronze);
      }
      for(let j=0;j<6;j++)batch.face([link(i,j),link(k,j),link(k,j+1),link(i,j+1)],
        j===1?gold:j<3?brass:bronze);
    }
  }
}

// The printed hems follow the exact outline of the two tails in rest space.
// Texture coordinates never move when wind travels across the fabric.
let weave:T.CanvasTexture|undefined;
function clothMap(){
  if(typeof document==='undefined')return null;
  if(weave)return weave;
  const canvas=document.createElement('canvas');
  canvas.width=512;canvas.height=256;
  const c=canvas.getContext('2d')!;
  const fill=(color:string|CanvasGradient,...rect:[number,number,number,number])=>{c.fillStyle=color;c.fillRect(...rect)};
  const seam=(color:string,width:number,dash:number[]=[])=>{
    c.setLineDash(dash);c.strokeStyle=color;c.lineWidth=width;c.stroke();
  };
  const shade=c.createLinearGradient(0,0,0,256);
  for(const [k,v] of [[0,'#ed391d'],[.27,'#ff5326'],[.71,'#df2716'],[1,'#aa1d15']] as const)shade.addColorStop(k,v);
  fill(shade,0,0,512,256);
  c.lineJoin='round';
  c.beginPath();c.moveTo(6,8);
  c.lineTo(502,61);c.lineTo(502-492*notch/span,128);c.lineTo(502,195);c.lineTo(6,248);
  seam('#881816',39);seam('#f48d28',34);seam('#ffd065',29);seam('#e5311a',13);
  seam('#93190f',4);
  for(const y of [31,225]){
    c.beginPath();c.moveTo(38,y);c.lineTo(433,y===31?73:183);
    seam('#ffe599b0',1.6,[4,3]);
  }
  fill('#b42014',0,0,37,256);
  fill('#791a12',36,0,2,256);fill('#ff7445',33,0,2,256);
  for(const x of [14,30]){
    c.beginPath();c.moveTo(x,11);c.lineTo(x,245);seam('#ffc981',1.5,[4,3]);
  }
  for(const y of [2.37,3.26]){
    c.beginPath();c.arc(10+(eye-hoist)*492/span,128-(y-center)*120/.536,7,0,tau);
    c.fillStyle='#542618';c.fill();
  }
  for(let j=0;j<512;j+=3){
    fill('#ffd69b30',j,0,1,256);
    fill('#46101725',0,j,512,1);
  }
  weave=new T.CanvasTexture(canvas);
  weave.colorSpace=T.SRGBColorSpace;weave.anisotropy=4;
  return weave;
}

export function roadFlag(scene:T.Scene,batch:Staff,x:number,z:number,h:number){
  staff(batch,x,z,h);
  const columns=25,rows=10,stride=columns+1,count=stride*(rows+1);
  const geo=new T.BufferGeometry(),index:number[]=[];
  const strips:{start:number;v:number;step:number;angle:number;length:number}[]=[];
  // Only upload a new pose when the distance-dependent animation advances.
  const position=new T.BufferAttribute(new Float32Array(count*3),3).setUsage(T.StreamDrawUsage);
  const uv=new T.BufferAttribute(new Float32Array(count*2),2);
  for(let j=0;j<=rows;j++){
    const v=2*j/rows-1,end=span-notch*(1-abs(v));
    const step=(end-binding)/(columns-1),slope=-v*.236/end;
    const start=j*stride;
    strips.push({start,v,step,angle:Math.atan(slope),length:step*hypot(1,slope)});
    for(let i=0;i<=columns;i++){
      const k=start+i,u=i?binding+(i-1)*step:0,y=v*.536+u*slope;
      uv.setXY(k,(10+492*u/span)/512,.5+y*120/(.536*256));
      if(i<2)position.setXYZ(k,hoist+u,y,0);
      if(i<columns&&j<rows)index.push(k,k+1,k+stride+1,k,k+stride+1,k+stride);
    }
  }
  geo.setIndex(index);geo.setAttribute('position',position);geo.setAttribute('uv',uv);
  geo.boundingSphere=new T.Sphere(new T.Vector3(1.25,-.1,.31),1.86);
  const map=clothMap();
  const mesh=new T.Mesh(geo,new T.MeshLambertMaterial({map,color:map?0xffffff:0xec4021,side:T.DoubleSide}));
  mesh.name='Roadside_Pennant';
  mesh.position.set(x-96,h+center,z-64);
  mesh.castShadow=mesh.receiveShadow=true;
  scene.add(mesh);

  // Integrate unit tangents along each yarn. Segment lengths stay fixed,
  // so deep folds shorten the projected length instead of stretching the hem.
  // The first two columns never move, including the entire eyelet strip.
  function pose(t:number){
    const phase=5.1*t+.52*sin(1.5*t)+.24*sin(.63*t);
    const breeze=.17+.135*sin(1.58*t)+.047*cos(2.7*t);
    for(const {start,v,step,angle,length} of strips){
      let a=position.getX(start+1),b=position.getY(start+1),d=0;
      for(let i=2;i<=columns;i++){
        const u=(binding+(i-1.5)*step)/span;
        const gust=.52+.29*sin(1.32*t-1.8*u)+.17*cos(.71*t-.8*u);
        const wave=8.75*u-phase+.46*v*u;
        const fold=(.32+.27*gust)*sin(wave)+(.08+.105*u)*sin(2.14*wave+.91*v+.52*t);
        const yaw=breeze+fold+.097*sin(3.6*v+u*5-.97*t);
        const pitch=angle-.034-(.28-.27*gust)*u+.085*cos(wave+.3*v)+.085*u*sin(1.34*wave+v);
        const flat=length*cos(pitch);
        a+=flat*cos(yaw);b+=length*sin(pitch);d+=flat*sin(yaw);
        position.setXYZ(start+i,a,b,d);
      }
    }
    position.needsUpdate=true;
    geo.computeVertexNormals();
  }
  let last=0;
  pose(0);
  return (camera:T.Camera,time=0)=>{
    if(time===last)return;
    const distance2=camera.position.distanceToSquared(mesh.position);
    if(time!==0&&(distance2>60**2||distance2>25**2&&abs(time-last)<1/15))return;
    pose(time);last=time;
  };
}
