import type {Valley} from '../../data/valley.ts';
import type {Ground} from '../../../packages/core/geography.ts';
import {random} from '../random.ts';
import type {Openings} from './terrain-visibility.ts';
import {batch,rect,white,whiteUV,type RoadBatch,type PostLevel} from './roadside-batch.ts';
import {paint} from './roadside-art.ts';
import {rolls} from './hay-bales.ts';
import * as T from '../../vendor/three.module.min.js';
import {cutLog} from '../forest/timber.ts';
import {roadFlag} from './road-flag.ts';
import {placeProps} from '../scene/scenery.ts';
import {rackAnchor,bendReflectors,roadFlags,slopeSigns} from '../../../packages/world/roadside-collision.ts';

const {sin,cos,PI}=Math, tau=2*PI;
type Make=(name:string)=>RoadBatch;
const iron=0x473a38, brass=0xf4ae54, cream=0xffe7aa;

function post(b:RoadBatch,x:number,y:number,h:number,levels:PostLevel[],n=8,angle=0){
  const p=(i:number,j:number)=>[x+cos(angle+(i+.5)*tau/n)*levels[j][1],h+levels[j][0],y+sin(angle+(i+.5)*tau/n)*levels[j][1]];
  const j=levels.length-1;
  for(let i=0;i<n;i++){
    for(let k=1;k<=j;k++){
      const col=levels[k][2]!,wood=levels[k][3];
      b.face([p(i,k-1),p(i,k),p(i+1,k),p(i+1,k-1)],col,
        wood?rect(528,6+58*(i%4),470,54):whiteUV,.94+.09*sin(i*5));
    }
    b.face([p(i,j),p(i+1,j),[x,h+levels[j][0],y]],levels[j][2]!);
  }
}
function fencePost(b:RoadBatch,x:number,y:number,h:number,top:number){
  post(b,x,y,h,[[-.19,.191],[.2,.187,0x683a23],[top-.24,.159,0xa96238,true],
    [top-.21,.177,iron],[top-.143,.177,0x554342],[top-.134,.16,brass],[top-.081,.16,0xaf6434],
    [top,.12,0xffcb78]],8);
}
// Rails run along a local axis, with chamfered edges lit separately.
function rail(b:RoadBatch,x:number,y:number,h:number,length:number,height:number,depth:number,alongX:boolean,tint:number){
  const p=(u:number,v:number,w:number)=>[x+(alongX?u:w),h+v,y+(alongX?w:u)];
  const a=length/2,t=height/2,d=depth/2,r=Math.min(t,d)*.38;
  const profile:[number,number][]=[[-t,-d+r],[-t+r,-d],[t-r,-d],[t,-d+r],[t,d-r],[t-r,d],[-t+r,d],[-t,d-r]];
  for(let i=0;i<8;i++){
    const l=profile[i],m=profile[(i+1)%8];
    b.face([p(-a,...l),p(a,...l),p(a,...m),p(-a,...m)],tint,rect(528,12+43*(i%5),455,41),
      [1,.90,1.08,1.08,1.18,.93,.87,.82][i]);
    for(const u of [-a,a])b.face([p(u,...l),p(u,...m),p(u,0,0)],0xc8864e);
  }
}
function fences(b:RoadBatch){
  const r=random(881),seen=new Set();
  for(const [x,y,u,v] of [[10,81,33,81],[10,81,10,111],[10,111,42,111],[42,111,42,105]]){
    const n=Math.ceil(Math.hypot(u-x,v-y)/3.2),across=x!==u;
    for(let i=0;i<=n;i++){
      const a=x+(u-x)*i/n,d=y+(v-y)*i/n,key=a+','+d;
      if(!seen.has(key)){fencePost(b,a,d,0,1.42+r()*.09);seen.add(key)}
      for(const h of [.48,1.03]){
        const X=(u-x)/n,Z=(v-y)/n;
        if(i<n)rail(b,a+X*.5,d+Z*.5,h,Math.hypot(X,Z)-.19,.22,.139,across,0xdf9b56);
        for(const side of [-1,1]){
          const p=(s:number,t:number)=>[a+(across?s:side*.149),h+t,d+(across?side*.149:s)];
          b.face([p(-.042,0),p(0,.047),p(.042,0),p(0,-.047)],iron);
        }
      }
    }
  }
}

// Rounded, double-sided enamel boards with raised rims and through bolts.
function board(b:RoadBatch,x:number,y:number,h:number,w:number,height:number,grade:boolean){
  const p=(u:number,v:number,d:number)=>[x+(grade?d:u),h+v,y+(grade?u:d)];
  const panel=(scale:number,depth:number)=>{
    const a=w*.5*scale,t=height*.5*scale,m=.108*scale;
    return [[-a,-t+m],[-a+m,-t],[a-m,-t],[a,-t+m],[a,t-m],[a-m,t],[-a+m,t],[-a,t-m]].map(([u,v])=>p(u,v,depth));
  };
  for(const sign of [-1,1]){
    let prev=panel(.945,0);
    for(const [k,d,col] of [[1,.106,iron],[.982,.132,brass],[.952,.144,cream],[.925,.145,iron],[.871,.143,iron],
      [.853,.138,grade?0xffc142:0x285651]]){
      const row=panel(k,d*sign);
      for(let i=0;i<8;i++){
        const j=(i+1)%8;
        b.face([prev[i],prev[j],row[j],row[i]],col);
      }
      prev=row;
    }
    const patch=grade?[896,640,122,122]:[757,866,237,92];
    const uv=(pt:number[])=>[patch[0]+(grade?pt[2]-y:pt[0]-x)*patch[2]*2/(w*.853),patch[1]-(pt[1]-h)*patch[3]*2/(height*.853)];
    b.face(prev,white,prev.map(uv));
    for(const a of [-1,1])for(const t of [-1,1]){
      const bolt=(u:number,v:number)=>p(a*w*.369+u,t*height*.337+v,.146*sign);
      b.face([bolt(-.032,0),bolt(0,.032),bolt(.032,0),bolt(0,-.032)],grade?iron:brass);
    }
  }
}
function markers(b:RoadBatch,ground:Ground){
  for(const [x,y] of slopeSigns){
    const h=ground(x,y)-.055,top=1.84;
    post(b,x,y,h,[[-.19,.15],[.23,.15,0x603919],[.42,.128,0x95542c,true],[.64,.132,cream],
      [.91,.128,0x8e4e26,true],[1.14,.129,cream],[top,.115,0x99552a,true],
      [top+.03,.15,iron],[top+.13,.15,brass],[top+.205,.077,cream]]);
    board(b,x,y,h+2.7,1.85,1.85,true);
  }
  for(let x=59;x<93;x+=3)for(const sign of [-1,1]){
    const y=(x<65?100:x<77?100-(x-65)/6:x<90?98+(x-77)*3/13:101)+sign*3.7;
    const h=ground(x,y)-.055;
    post(b,x,y,h,[[-.14,.125],[.13,.122,0x64381f],[.447,.107,0xa85f33,true],[.48,.12,iron],
      [.536,.119,0x423a35],[.667,.12,sign<0?0xff4b19:0xffeda7],[.7,.116,iron],[.755,.088,0xffcd7d]],7);
  }
}

function bendMarkers(make:Make,layout:Valley,ground:Ground){
  // Keep the cream and orange bands visible from a low seat. Bake a batch
  // for each lane so the west-side signs don't keep both runs on screen.
  const lanes=new Map<string,RoadBatch>();
  const profile:PostLevel[]=[[-.14,.12],[.11,.116,iron],[.684,.099,0xa85f33,true],
    [.71,.119,iron],[.884,.117,cream],[1.043,.12,0xff591e],[1.087,.09,brass]];
  bendReflectors(layout,(x,y,angle,key)=>{
    if(!lanes.has(key))lanes.set(key,make('Bend_'+key));
    post(lanes.get(key)!,x,y,ground(x,y)-.055,profile,6,angle);
  });
  for(const batch of lanes.values())batch.finish();
}

function claw(b:RoadBatch,ground:Ground){
  const x=46,y=42,h=ground(x,y)-.055,levels:[number,number][]=[[-.25,1.201],[.21,1.128],[.61,1.035],[1.52,.963],[1.868,.929],[1.924,.885]];
  const shape=(a:number,t:number,r:number)=>[x+r*cos(a)*(1+.033*sin(7*a)),h+t,y+r*sin(a)*(1+.022*cos(5*a))];
  const topUV=(a:number)=>[640+120*cos(a),640+120*sin(a)];
  const n=32;
  for(let i=0;i<n;i++){
    const a=tau*i/n,u=tau*(i+1)/n;
    for(let k=1;k<levels.length;k++){
      const l=levels[k-1],s=levels[k];
      b.face([shape(a,...l),shape(a,...s),shape(u,...s),shape(u,...l)],k===5?0xf6af64:white,
        k===5?whiteUV:[[522+i*15,470-l[0]*99],[522+i*15,470-s[0]*99],[537+i*15,470-s[0]*99],[537+i*15,470-l[0]*99]],
        (.86+.12*sin(a*4)+.19*cos(a*13))*(k<2?.56:1));
    }
    b.face([shape(a,...levels[5]),shape(u,...levels[5]),[x,h+1.925,y]],white,[topUV(a),topUV(u),[640,640]]);
  }
  for(let j=0;j<8;j++){
    const a=j*tau/8,tip=shape(a,-.025,1.39+.069*sin(j*3));
    tip[1]=ground(tip[0],tip[2])-.11;
    const root=shape(a+.15,.82+.16*sin(j*2),.97),center=shape(a,.29,1.22);
    for(const side of [-1,1]){
      const base=shape(a+side*.23,-.28,1.16);
      b.face([root,base,center],0x894927,rect(547,288,130,192));
      b.face([center,base,tip],0x78381d);
    }
  }
  // Three torn strips of exposed sapwood follow the taper around the front.
  for(let j=-1;j<=1;j++){
    const p=(i:number,w:number,offset:number)=>{
      const f=i/11,t=.434+f*(1.28-.125*j*j)-j*.068;
      const a=PI/2-.286*j-.39*(f-.5)+.059*sin(f*PI)+w*(.04+.96*sin(PI*f)**.8)+.008*sin(i*3.6+j);
      const k=levels.findIndex(([v])=>v>=t),[l,r]=levels[k-1],[s,d]=levels[k];
      return shape(a,t,r+(d-r)*(t-l)/(s-l)+offset);
    };
    for(let i=0;i<11;i++)for(const [width,depth,col] of [[.116,.017,0x552211],[.095,.028,0xffab47],[.054,.035,0xffdb76],[.029,.042,0xab4923]])
      b.face([p(i,width,depth),p(i+1,width,depth),p(i+1,-width,depth),p(i,-width,depth)],col);
  }
}
function yard(b:RoadBatch,scene:T.Scene,cx:number,cy:number,height:number){
  const source=cutLog('pine');source.updateMatrixWorld();
  const logs=[-.58,0,.58];
  source.traverse(part=>{
    if(!(part instanceof T.Mesh))return;
    const batch=new T.InstancedMesh(part.geometry,part.material,3);
    batch.name='Roadside_RackLogs';batch.castShadow=batch.receiveShadow=true;
    const transform=new T.Object3D(),m=new T.Matrix4();
    logs.forEach((log,i)=>{
      transform.position.set(cx-96,height+(i===1?.84:.55),cy+log-64);
      transform.scale.set(4.7/2.4,.24/.205,.24/.205);transform.rotation.x=i*1.6;transform.updateMatrix();
      batch.setMatrixAt(i,m.multiplyMatrices(transform.matrix,part.matrixWorld));
    });
    scene.add(batch);
  });
  for(const y of [cy-.9,cy+.9]){
    for(const x of [cx-2.6,cx+2.6])fencePost(b,x,y,0,2.5);
    rail(b,cx,y,1.86,5.4,.177,.17,true,0xb67339);
  }
  for(const x of [cx-1.83,cx+1.83]){
    rail(b,x,cy,.139,2.12,.34,.38,false,0x955635);
    rail(b,x,cy,.442,.55,.301,.38,false,0x8e542e);
  }
  fencePost(b,cx,cy+5.2,0,1.673);
  board(b,cx,cy+5.2,2.1,2.9,1.05,false);
}

export function roadside(scene:T.Scene,layout:Valley,names:Record<string,T.Object3D>,ground:Ground){
  const material=new T.MeshLambertMaterial({map:paint(),vertexColors:true,side:T.DoubleSide});
  for(const [name,mesh] of Object.entries(names))
    if(/^(Home_Fences|Hay_Bales|Claw_Stump|Road_SlopeSigns|Cargo_Rack_log|Cargo_Yard_)/.test(name))mesh.visible=false;
  const make:Make=name=>batch(scene,name,material);
  const hay=make('Bales'),loose=make('Straw');
  rolls(hay,loose,ground);
  const bales=hay.finish(),straw=loose.finish(false);
  const piles=placeProps(scene,layout,'hay',[bales,straw]).map(pile=>({
    pile,box:new T.Box3().setFromObject(pile),
    stalks:pile.children[1],center:pile.localToWorld(new T.Vector3(-26.65,0,28))
  }));
  const home=make('Fences');fences(home);home.finish();
  const signs=make('Markers');
  markers(signs,ground);
  const flags=roadFlags.map(([x,y])=>roadFlag(scene,signs,x,y,ground(x,y)-.055));
  signs.finish();
  bendMarkers(make,layout,ground);
  const stump=make('Claw');claw(stump,ground);
  placeProps(scene,layout,'stump',[stump.finish()]);
  const rack=make('Yard'),{x,y}=rackAnchor(layout),h=ground(x,y)-.055;
  yard(rack,scene,x,y,h);rack.finish().position.y=h;
  const update=(camera:T.Camera,time=0)=>{
    const p=camera.position;
    for(const {stalks,center} of piles)stalks.visible=(p.x-center.x)**2+(p.z-center.z)**2<28*28;
    for(const update of flags)update(camera,time);
  };
  const sun=scene.children.find((o):o is T.DirectionalLight=>o instanceof T.DirectionalLight&&o.castShadow);
  update.prepareView=(reflection:boolean,openings:Openings)=>{
    const cast=!reflection&&sun&&(sun.shadow.autoUpdate||sun.shadow.needsUpdate);
    const shade=cast?sun.shadow.getFrustum():null;
    for(const {pile,box} of piles){
      pile.visible=!openings||openings(box)||!!shade?.intersectsBox(box);
    }
  };
  return update;
}
