import type {Valley} from '../../data/valley.ts';
import type {Ground} from '../../../packages/core/geography.ts';
import * as T from '../../vendor/three.module.min.js';
import {railLayout} from '../../../packages/gameplay/routes.ts';
import {railWood,pole,trunk,cut,sign} from './rail-wood.ts';

const {sin,cos,PI}=Math;
const up=new T.Vector3(0,1,0),object=new T.Object3D();

function world(x:number,y:number,h:number){return new T.Vector3(x-96,h,y-64)}

function surface(){
  const position:number[]=[],uv:number[]=[],color:number[]=[],index:number[]=[];
  function vertex(x:number,y:number,z:number,[u,v,w,h]:number[],s:number,t:number,l:number){
    position.push(x,y,z);uv.push((u+w*s)/1024,1-(v+h*t)/1024);color.push(l,l,l);
    return position.length/3-1;
  }
  function finish(){
    const g=new T.BufferGeometry();
    for(const [key,data,size] of [['position',position,3],['uv',uv,2],['color',color,3]] as const)
      g.setAttribute(key,new T.Float32BufferAttribute(data,size));
    g.setIndex(index);g.computeVertexNormals();return g;
  }
  return {vertex,index,finish};
}

// The long axis is local Y. A slight bow, uneven adze cuts and a taper
// interrupt the straight silhouette. The dark ends seat in the uprights.
function timber(post:boolean,brace=false){
  const {vertex,index,finish}=surface(),n=post?10:8;
  const profile=post?
    [[-.16,.209,.39],[.30,.19,.88],[1.76,.179,1],[1.82,.174,1.15],[1.87,.143,1.36]]:
    [[-.5,.135,.33],[-.435,.147,1],[.032,.141,1.08],[.44,.134,1],[.5,.128,.36]];
  const ends:number[][][]=[[],[]];
  for(const [j,[y,r,light]] of profile.entries()){
    const t=(y-profile[0][0])/(profile.at(-1)![0]-profile[0][0]);
    for(let i=0;i<=n;i++){
      const a=2*PI*i/n;
      const radius=r*(1+.039*sin(3*a+.9*t)+.025*cos(5*a-2*t));
      const x=radius*sin(a)+(post?0:.018*sin(t*PI)),z=radius*cos(a);
      const id=vertex(x,y,z,post?trunk:pole,t,i/n,light*(1+.09*sin(4*a+1)));
      if(i&&j)index.push(id-n-2,id-n-1,id, id-n-2,id,id-1);
      if(brace&&!j)ends[0].push([x,y,z]);
      if((post||brace)&&j===profile.length-1)ends[1].push([x,y,z]);
    }
  }
  for(const [end,ring] of ends.entries()){
    if(!ring.length)continue;
    // The main spans terminate inside the post. Only exposed ends need caps.
    const center=vertex(0,ring[0][1],0,cut,.5,.5,1);
    if(!end)ring.reverse();
    for(const [i,[x,y,z]] of ring.entries()){
      const v=vertex(x,y,z,cut,.5+x*3.28,.5+z*3.28,.96);
      if(i)index.push(center,v-1,v);
    }
  }
  const g=finish(),normal=g.attributes.normal;
  // Weld the shading across the split in the wrapped texture coordinates.
  const a=new T.Vector3(),b=new T.Vector3();
  for(let i=0;i<profile.length*(n+1);i+=n+1){
    a.fromBufferAttribute(normal,i).add(b.fromBufferAttribute(normal,i+n)).normalize();
    for(const k of [i,i+n])normal.setXYZ(k,a.x,a.y,a.z);
  }
  return g;
}

// Thin whitewashed boards on either face of the post, with a chamfer and
// exposed wood along the edges. Local +X always points along the climb.
function boards(){
  const {vertex,index,finish}=surface();
  const outline=[[-.59,-.26],[-.53,-.33],[.54,-.33],[.59,-.27],
    [.59,.27],[.53,.33],[-.54,.33],[-.59,.27]];
  for(const side of [-1,1]){
    const tri=(a:number,b:number,c:number)=>side>0?index.push(a,b,c):index.push(c,b,a);
    function point([x,y]:number[],z:number,s:number,l:number,face=false){
      return face?vertex(x*s,y*s,z*side,sign,.5+x/1.18,.5-y/.66,l):
        vertex(x*s,y*s,z*side,pole,.5+x*.78,.47-y*.6,l);
    }
    const rows:[number,number,number][]=[[.166,.96,.51],[.182,1,.86],[.223,1,.95],[.239,.955,1.2]];
    for(let i=0;i<8;i++){
      const a=outline[i],b=outline[(i+1)%8];
      for(let j=0;j<rows.length-1;j++){
        const p=point(a,...rows[j]),q=point(b,...rows[j]);
        const r=point(b,...rows[j+1]),s=point(a,...rows[j+1]);
        tri(p,q,r);tri(p,r,s);
      }
      tri(point([0,0],.239,.955,1,true),point(a,.239,.955,1,true),point(b,.239,.955,1,true));
      tri(point([0,0],.166,.96,.6),point(b,.166,.96,.6),point(a,.166,.96,.6));
    }
  }
  return finish();
}

function arrowGeometry(){
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute([
    -.38,-.19,.243, .43,0,.243, -.38,.19,.243,
    -.38,-.19,-.243, -.38,.19,-.243, .43,0,-.243,
  ],3));
  g.setIndex([0,1,2,3,4,5]);g.computeVertexNormals();return g;
}

function hardware(points:number[][],n:number){
  return new T.LatheGeometry(points.map(([r,y])=>new T.Vector2(r,y)),n);
}

// railLayout also drives collision.js. Keep each beam centred on the exact
// span, including its grade, and leave every parking pullout open.
export function guardrails(scene:T.Scene,layout:Valley,ground:Ground){
  const {posts,rails}=railLayout(layout);
  if(!posts.length)return;
  const wood=new T.MeshStandardMaterial({map:railWood(),vertexColors:true,roughness:.92});
  function batch(name:string,geometry:T.BufferGeometry,material:T.Material,count:number){
    const m=new T.InstancedMesh(geometry,material,count);
    m.name='MountainRail_'+name;m.castShadow=m.receiveShadow=true;
    scene.add(m);return m;
  }
  const iron=new T.MeshStandardMaterial({color:0x4c4139,roughness:.54,metalness:.46});
  const brass=new T.MeshStandardMaterial({color:0xd59247,roughness:.49,metalness:.35});
  const strap=hardware([[.161,-.066],[.204,-.053],[.204,.053],[.161,.066]],10);
  const bolt=hardware([[.057,0],[.047,.027],[0,.027]],6);
  const uprights=batch('FacetedPosts',timber(true),wood,posts.length);
  const collars=batch('MetalCollars',strap,iron,posts.length*2);
  const bolts=batch('BrassBolts',bolt,brass,posts.length*4);
  const spans=batch('WarmRails',timber(false),wood,rails.length*2);
  const braces=batch('DiagonalBraces',timber(false,true),wood,Math.ceil(rails.length/3));

  function place(mesh:T.InstancedMesh,i:number){
    object.updateMatrix();mesh.setMatrixAt(i,object.matrix);
  }
  const tint=new T.Color();
  for(const [i,[x,y,turn]] of posts.entries()){
    const h=ground(x,y);
    object.position.copy(world(x,y,h));
    object.scale.setScalar(1);object.rotation.set(0,turn+2.4*i,0);
    place(uprights,i);
    uprights.setColorAt(i,tint.setScalar(.91+.14*sin(7*i)));
    for(const [j,lift] of [.74,1.39].entries()){
      object.position.copy(world(x,y,h+lift));
      object.rotation.set(0,-turn,0);
      place(collars,i*2+j);
      for(const side of [-1,1]){
        object.position.set(x-96-side*.2*sin(turn),h+lift,y-64+side*.2*cos(turn));
        object.rotation.set(side*PI/2,-turn,0,'YXZ');
        place(bolts,4*i+2*j+(side>0?1:0));
      }
    }
  }

  function beam(mesh:T.InstancedMesh,i:number,a:T.Vector3,b:T.Vector3,size:number){
    const v=b.clone().sub(a);
    object.position.lerpVectors(a,b,.5);
    object.scale.set(size,v.length(),size);
    object.quaternion.setFromUnitVectors(up,v.normalize());
    // Turn each pole around its own axis so adjacent knots never line up.
    object.rotateY(i*2.39);
    place(mesh,i);
    mesh.setColorAt(i,tint.setHex(mesh===braces?0xc09579:0xfff9ee).multiplyScalar(.95+.14*cos(4*i)));
  }
  let brace=0;
  const chevrons=[];
  for(const [i,[a,b]] of rails.entries()){
    const [x,y,turn]=a,[u,v,nextTurn]=b,h=ground(x,y),k=ground(u,v);
    for(const [j,lift] of [.74,1.39].entries()){
      beam(spans,i*2+j,world(x,y,h+lift),world(u,v,k+lift),1+.038*sin(i*7+j*2));
    }
    if(i%3===1){
      // Attach the brace behind the rails instead of piercing the lower log.
      const angle=Math.atan2(v-y,u-x),dx=-.19*sin(angle),dy=.19*cos(angle);
      beam(braces,brace++,world(x+dx,y+dy,h+.18),world(u+dx,v+dy,k+1.41),.61);
    }
    const bend=Math.atan2(sin(nextTurn-turn),cos(nextTurn-turn));
    if(Math.abs(bend)>.09&&i%2===0)chevrons.push({x,y,turn:turn+bend*.5});
  }
  braces.count=brace;
  const panels=batch('ReflectorBoards',boards(),wood,chevrons.length);
  const paint=new T.MeshStandardMaterial({color:0xd6431b,roughness:.8});
  const arrows=batch('OrangeChevrons',arrowGeometry(),paint,chevrons.length);
  object.scale.setScalar(1);
  for(const [i,{x,y,turn}] of chevrons.entries()){
    object.position.copy(world(x,y,ground(x,y)+1.80));
    object.rotation.set(0,-turn,0);
    place(panels,i);place(arrows,i);
  }
}
