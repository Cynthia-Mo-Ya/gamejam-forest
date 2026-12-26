import * as T from '../../vendor/three.module.min.js';

// The four implements grow out of a common palm-sized stem. Their local Y
// points along the grain and Z points towards the working edge.
type Point=[number,number,number];
type Ring=[...Point,number,number?];
const V=T.Vector3, tau=2*Math.PI, {sin,cos}=Math;
const cut=0xf2bd75, core=0xbf7439, vine=0x967044, bark=0x8a4b2b, dark=0x512b1e;
const cedar=0x427344, bud=0x97af4c, horn=0xe0c593;
const material=new T.MeshStandardMaterial({vertexColors:true,roughness:.97,metalness:0,side:T.DoubleSide});
const geometries=new Map<string,T.BufferGeometry>();

function carve(kind:string){
  const pos:number[]=[],tint:number[]=[],index:number[]=[];
  let seed=138;
  const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  const color=new T.Color();
  function vertex(p:T.Vector3,c:number,value=1){
    const i=pos.length/3;
    pos.push(p.x,p.y,p.z);
    color.setHex(c).multiplyScalar(value);
    tint.push(color.r,color.g,color.b);
    return i;
  }
  function patch(a:number,b:number,c:number,d:number){index.push(a,b,c,a,c,d)}
  // Parallel transport the section along each bend. The shape, flank colour
  // and rough flutes persist down a limb even where it doubles back.
  function limb(rows:Ring[],base:number,n=9,rough=.13){
    const points=rows.map(p=>new V(p[0],p[1],p[2]));
    const flutes=Array.from({length:n},(_,i)=>[1+rough*(random()-.5),.68+random()*.5+.1*cos(i*2.4)]);
    const rings:number[][]=[];
    let u:T.Vector3|undefined;
    rows.forEach((row,j)=>{
      const a=points[j],t=points[Math.min(j+1,rows.length-1)].clone().sub(points[Math.max(0,j-1)]).normalize();
      if(!u)u=Math.abs(t.x)<.85?new V(1,0,0):new V(0,0,1);
      u.addScaledVector(t,-u.dot(t)).normalize();
      const v=new V().crossVectors(t,u),ring:number[]=[];
      for(let i=0;i<n;i++){
        const angle=tau*i/n+.085*sin(j*1.1+seed*.00001);
        const [shape,shade]=flutes[i],r=row[3]*shape;
        const p=a.clone().addScaledVector(u,r*cos(angle)).addScaledVector(v,r*sin(angle));
        ring.push(vertex(p,row[4]??base,shade*(.92+random()*.16)));
      }
      if(j)for(let i=0;i<n;i++){
        const next=(i+1)%n,prev=rings[j-1];
        patch(prev[i],prev[next],ring[next],ring[i]);
      }
      rings.push(ring);
    });
    for(const side of [0,1]){
      const row=side?rows.length-1:0,last=rings[row],a=vertex(points[row],rows[row][4]??base);
      for(let i=0;i<n;i++){
        const k=(i+1)%n;
        index.push(a,last[side?i:k],last[side?k:i]);
      }
    }
  }
  // Folded leaves with a warm central ridge and dark petiole.
  function leaf(base:Point,delta:Point,w:number,c:number,twist=0){
    const a=new V(...base),d=new V(...delta),axis=d.clone().normalize();
    const x=new V().crossVectors(axis,Math.abs(axis.z)>.9?new V(0,1,0):new V(0,0,1)).normalize().applyAxisAngle(axis,twist);
    const z=new V().crossVectors(axis,x),point=(t:number,s:number,h:number,v:number)=>vertex(a.clone().addScaledVector(d,t).addScaledVector(x,s*w).addScaledVector(z,h*w),c,v);
    const from=point(0,0,0,.38),to=point(1,0,-.26,1.46);
    const lo=point(.35,-.92,0,.62),hi=point(.43,1,0,.89),mid=point(.45,0,.51,1.26);
    const near=point(.72,-.7,.06,.88),far=point(.74,.55,.05,1.06);
    index.push(from,lo,mid,from,mid,hi,lo,near,mid,mid,far,hi,mid,near,to,mid,to,far);
  }
  function tuft(p:Point,scale:number,angle:number,c=cedar){
    for(let i=-2;i<3;i++){
      const a=angle+i*.55;
      leaf(p,[scale*.85*sin(a),scale*cos(a),scale*(.24*sin(3*i)-.17)],scale*.245,i===1?bud:c,i*.77);
    }
  }
  // Cross-lashed willow with the ends tucked into the turn beneath it.
  function bind(y:number,r:number,n:number,angle=0){
    for(let j=0;j<n;j++){
      const path:Ring[]=[];
      for(let i=0;i<=16;i++){
        const a=i*tau/16,b=r+.009*sin(2*a+.6*j);
        path.push([b*cos(a),y+.047*j+(.018+angle)*cos(a-.68*j),b*sin(a),.028]);
      }
      limb(path,j%2?vine:0xbf9558,6);
    }
  }
  function knot(p:Point,d:Point,r:number){
    const a=new V(...p),v=new V(...d);
    limb([[...p,r,dark],[...a.clone().addScaledVector(v,.57).toArray(),r*.77],
      [...a.clone().addScaledVector(v,.94).toArray(),r*.62],
      [...a.add(v).toArray(),r*.52,cut]],bark,8);
  }
  const river=kind==='rake', timber=river?0x89654a:kind==='hook'?0x754129:bark;
  // The straight central section fits the cupped paw. Keep the tail short
  // and flared so the club clears the ground on a running contact frame.
  limb([[.026,-.357,.017,.079,cut],[.02,-.33,.015,.107],[0,-.258,0,.087],
    [0,-.21,0,.08],[0,0,0,.08],[0,.215,0,.08],[0,.32,0,.094]],timber,12,.056);
  if(kind==='club'){
    // A broken pine burl. Overlapping plates echo the tufts on the shoulders.
    limb([[0,.26,0,.09],[.032,.53,.022,.116],[-.008,.77,.024,.105],[-.06,.93,.008,.18],
      [-.04,1.16,-.015,.24],[0,1.4,0,.306],[.05,1.57,.018,.32],[.065,1.686,.035,.253],
      [.065,1.694,.035,.213,cut],[.065,1.701,.035,.175,core],[.082,1.706,.045,.138,cut],
      [.082,1.71,.045,.091,core],[.082,1.711,.045,.06,cut]],0x915333,14,.28);
    for(let i=0;i<12;i++){
      const a=i*tau/12,r=.255+random()*.03;
      const pt=(w:number,y:number,b:number):Ring=>[.035+(a<3?.013:0)+w*cos(a),y,.015+w*sin(a),b];
      limb([pt(r*.52,.845+random()*.34,.011),pt(r*.86,1.22,.082),pt(r,1.44,.095),
        pt(r,1.56+random()*.087,.072),pt(r*.83,1.68+random()*.06,.012)],i%3?0x85482b:0xab6540,6);
    }
    knot([-.152,1.18,.03],[-.21,.22,.06],.136);
    knot([.16,1.36,-.14],[.21,.115,-.067],.115);
    knot([.04,.68,.025],[.12,.09,.07],.054);
    bind(.84,.14,3,.024);
    tuft([-.135,1.04,-.04],.26,-1.21);tuft([.11,1.12,.126],.21,1.04);
  }else if(kind==='hook'){
    // A single antler lashed into a split sapling, including a short brow
    // tine and chipped dark root. The long tip turns back under the load.
    limb([[0,.292,0,.092],[.016,.64,-.042,.113],[.004,.93,-.096,.091],
      [-.018,1.25,-.067,.121],[0,1.46,-.082,.144],[.01,1.63,-.19,.097],[.01,1.79,-.26,.035,cut]],timber,11);
    knot([0,.91,-.07],[.11,.14,-.13],.083);
    limb([[0,1.182,.008,.082,0x72442c],[0,1.39,.024,.132,0x8a5739],[0,1.607,.04,.177,0xb08c5e],
      [.014,1.763,.135,.159],[.018,1.81,.306,.141],[.024,1.794,.484,.114],
      [.019,1.693,.612,.104],[.01,1.533,.657,.084,0xeddaaf],
      [0,1.387,.635,.054,0xf8e8bb],[0,1.235,.548,.007,0xffefc7]],horn,12);
    limb([[0,1.609,.062,.133,0xa07952],[0,1.839,-.086,.101],
      [-.01,1.984,-.111,.058],[0,2.134,-.073,.005,0xffebba]],horn,9);
    limb([[0,1.735,.434,.072],[.016,1.634,.45,.055],[.026,1.498,.37,.005,0xffeabe]],horn,7);
    bind(1.238,.164,5,.026);
    for(const side of [-1,1])limb([[.135*side,1.28,-.131,.026],[.161*side,1.385,0,.028],
      [.133*side,1.485,.095,.023]],0x72452c,6);
  }else if(kind==='branch'){
    // A living hazel fork. Shoots grow on both sides and end at a leaf base.
    limb([[0,.275,0,.091],[.026,.53,0,.082],[-.018,.71,.028,.089],[-.045,.95,.042,.099],
      [.036,1.24,.01,.072],[.013,1.57,-.05,.051],[-.105,1.81,.025,.033],[-.128,2.02,.14,.012]],0x86613a,10);
    for(const s of [-1,1]){
      const z=s>0?.12:.017,h=s>0?.02:-.13;
      limb([[-.027,.933,.03,.085],[s*.14,1.15,z,.067],[s*.31,1.34+h,z,.064],
        [s*.403,1.61+h,z+.014,.045],[s*.385,1.779+h,z+.10,.036],[s*.32,1.975+h,z+.187,.012]],0x82522e);
      limb([[s*.292,1.325+h,z,.05],[s*.51,1.395+h,z+.015,.035],[s*.64,1.527+h,z-.027,.013]],0x795136);
      tuft([s*.62,1.51+h,z-.027],.224,s*1.11,0x638532);
      tuft([s*.392,1.69+h,z+.06],.31,s*.51,0x589147);
      tuft([s*.325,1.95+h,z+.174],.23,-s*.19,0x90ae41);
      for(let i=0;i<3;i++){
        const x=s*(.45+.064*i),y=1.417+h+.076*(i%2);
        limb([[x,y-.064,z,.023],[x,y,z+.04,.059],[x,y+.055,z+.052,.016,0xf7ad4e]],0xd7692e,8);
      }
    }
    tuft([-.103,1.825,.066],.34,-.31,0x648d39);
    tuft([.018,1.48,-.026],.28,.62,0x447634);
    knot([-.026,.768,.01],[-.085,.126,-.072],.05);
  }else{
    // Forked driftwood, seven hooked roots and dark wet tips. Roots vary in
    // thickness and length, with the middle one at the log's contact point.
    limb([[0,.277,0,.092],[-.026,.585,-.01,.102],[.012,.903,.021,.095],[.019,1.18,.007,.107],
      [.004,1.495,.012,.084],[0,1.759,0,.088]],timber,10);
    for(const s of [-1,1]){
      limb([[.022,1.097,.011,.085],[.164*s,1.37,.012,.079],[.345*s,1.51,-.01,.066],
        [.497*s,1.63,-.047,.054],[.538*s,1.78,-.025,.034]],timber);
    }
    limb([[-.873,1.8,.021,.032,cut],[-.719,1.748,-.018,.098],[-.424,1.713,-.021,.103],
      [-.084,1.77,0,.116],[.245,1.75,.029,.099],[.537,1.725,-.02,.113],[.748,1.747,.022,.098],[.834,1.81,.09,.048,cut]],timber,11);
    for(let i=-3;i<=3;i++){
      const k=i/3,x=.226*i,h=1.77-.034*Math.abs(k),r=.085+random()*.013;
      limb([[x,h-.018,-.076,r*.65,dark],[x,h,.042,r,0x68412d],
        [x+.02*k,h+.036,.176,r*.94,0xa67445],[x+.028*k,h+.01,.31,r*.78,0xc09260],
        [x+.043*k,h-.076,.426,r*.57,0xe0b782],[x+.033*k,1.52+.033*sin(i*3.8),.495-.06*k*k,.016,0xf7d598]],timber,8);
    }
    bind(1.55,.111,4);
    tuft([-.618,1.77,-.049],.217,-.65,0x61784b);
    tuft([.418,1.738,.018],.186,.62,0x758b4a);
  }
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  geometry.setAttribute('color',new T.Float32BufferAttribute(tint,3));
  geometry.setIndex(index);geometry.computeVertexNormals();
  return geometry;
}

export function rangerTool(kind:string){
  if(!geometries.has(kind))geometries.set(kind,carve(kind));
  const tool=new T.Mesh(geometries.get(kind),material);
  tool.name='FieldTool_'+kind;
  tool.castShadow=tool.receiveShadow=true;
  return tool;
}
