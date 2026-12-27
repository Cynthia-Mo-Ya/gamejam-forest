import {shopWindows} from '../../../packages/world/town-collision.ts';
import {landmark} from './shop-landmarks.ts';
import type {Valley} from '../../data/valley.ts';
import {type Batch,type Facade,type Models} from './building-batch.ts';
import {white,concrete,planks} from './building-atlas.ts';
import {cream,iron,oak,edge,brass,type Shop,type Store,entrance,eaves} from './shop-models.ts';
import {roofSkin,relief,sheet,shutter,flowerBox} from './shop-surfaces.ts';

const {sin,cos,PI,abs,hypot}=Math;

// Leave an uninterrupted floor between the door and every wall. The frames
// and clerestories are part of the shell. Sun can reach the floor through them.
function shellWall(b:Batch,shop:Store,nx:number,nz:number,face:Facade,eave:number,street:boolean,width:number){
  const {kind,paint,trim}=shop;
  const openings=[];
  if(street){
    openings.push([0,2.4,.29,2.82]);
    for(const offset of shopWindows[kind]){
      const u=(nz||1)*offset;
      openings.push([u,1.52,1.39,2.71]);
    }
  }else if(nx){
    for(const s of [-1,1])openings.push([s*width*.221,1.39,1.205,2.495]);
  }else{
    for(const s of [-1,1])openings.push([s*width*.248,1.735,1.43,2.748]);
  }
  const interior=0xe4d6bc;
  function wall(a:number,d:number,y0:number,y1:number){
    if(d<=a||y1<=y0)return;
    const u=(a+d)*.5,span=d-a;
    face.box(u,(y0+y1)*.5,0,span,y1-y0,.30,edge);
    for(let i=0;i<17;i++){
      const bot=Math.max(.287+.254*i,y0),top=Math.min(.287+.254*(i+1),y1);
      if(top-bot<.008)continue;
      const h=(top+bot)*.5,wood=b.wood();
      const tone=(.88+b.r()*.23)*(h>eave-.42?.72:h<.53?.78:1);
      // Each clapboard overlaps the board below. Split the longer runs
      // into staggered pieces so knots are not stretched across an entire wall.
      const count=Math.ceil(span/4.45);
      let left=a;
      for(let j=1;j<=count;j++){
        const right=j===count?d:a+span*(j+(i%2?.16:-.16))/count;
        const p=face.point;
        b.quad([p(left,bot,.192),p(right-.006,bot,.192),p(right-.006,top,.156),p(left,top,.156)],
          paint,b.wood(),tone*(.93+b.r()*.14)*face.fill);
        left=right;
      }
      b.quad([face.point(a,bot,.192),face.point(d,bot,.192),face.point(d,bot,.151),face.point(a,bot,.151)],edge);
      face.panel(u,h,-.162,span,top-bot-.003,h<1.217?paint:interior,wood,tone*.94);
    }
  }
  openings.sort(([a],[d])=>a-d);
  let left=-width*.5;
  for(const [u,w,y0,y1] of openings){
    wall(left,u-w*.5,.29,eave);
    wall(u-w*.5,u+w*.5,.29,y0);
    wall(u-w*.5,u+w*.5,y1,eave);
    left=u+w*.5;
    if(y0===.29)continue;
    const mid=(y0+y1)*.5;
    for(const s of [-1,1]){
      face.box(u+s*(w*.5+.043),mid,0,.138,y1-y0+.24,.482,cream,b.wood());
      face.box(u,(s<0?y0:y1)+s*.032,0,w+.323,.148,.517,cream,b.wood());
    }
    face.box(u,mid,.048,.078,y1-y0,.135,cream,b.wood());
    face.box(u,street?mid+.28:mid,.048,w,.069,.117,cream,b.wood());
    face.box(u,y0-.141,-.199,w+.308,.115,.226,oak,b.wood());
    face.box(u,y1+.108,.19,w+.399,.076,.182,trim,b.wood());
    face.box(u,y1+.164,.205,w+.448,.04,.17,cream,b.wood());
    if(!street){
      for(const side of [-1,1]){
        const j=u+side*(w*.5+.324);
        face.box(j,mid,.211,.413,1.517,.047,trim,b.wood());
        face.panel(j,mid,.242,.349,1.33,trim,planks,1.42);
        for(const k of [-1,1])face.panel(j,mid+k*.521,.247,.333,.056,iron);
      }
    }
  }
  wall(left,width*.5,.29,eave);
  const gap=street?1.20:0;
  for(const side of [-1,1]){
    const length=width/2-gap,u=side*(width/2+gap)/2;
    face.box(u,.525,.182,length,.291,.096,trim,b.wood());
    face.box(u,.434,-.176,length,.225,.118,oak,b.wood());
    face.box(u,1.166,-.188,length,.085,.124,oak,b.wood());
    face.box(side*(width/2-.047),eave*.5+.1,.073,.304,eave-.19,.347,cream,b.wood());
    face.box(side*(width/2-.27),eave*.5+.11,-.204,.224,eave-.21,.24,oak,b.wood());
  }
  face.box(0,eave-.171,.168,width+.139,.213,.186,cream,b.wood());
  face.box(0,eave-.262,-.196,width,.291,.216,oak,b.wood());
  if(street){
    for(const s of [-1,1])face.box(s*1.293,1.58,-.122,.176,2.55,.307,cream);
    face.box(0,2.928,-.126,2.765,.216,.296,oak,b.wood());
  }
}

function emptyRoom(b:Batch,front:Facade,span:number,depth:number,eave:number){
  const count=Math.ceil(depth/.34),step=depth/count;
  for(let i=0;i<count;i++){
    const d=(i+.5)*step;
    for(let j=-1;j<=1;j++){
      const v=j*span/3,grain=b.wood();
      const sun=(.83+b.r()*.243)*(j===0?1:.86)*(i===0||i===count-1?.75:1);
      front.top(v,.328,-d,span/3-.007,step-.005,0xcda981,grain,sun);
      front.top(v,eave-.109,-d,span/3,step+.001,0xbc9976,grain,.81);
    }
  }
  const beams=Math.ceil(depth/2.47);
  for(let i=1;i<beams;i++){
    const d=-depth*i/beams;
    front.box(0,eave-.262,d,span-.194,.313,.225,oak,b.wood());
    for(const s of [-1,1]){
      front.box(s*(span/2-.827),eave-.561,d,1.38,.149,.173,oak,b.wood(),-s*.64);
      front.box(s*(span/2-1.62),eave-.27,d,.136,.351,.254,iron);
    }
  }
  // Daylight falling across the entrance sill guides the player back out.
  front.top(0,.335,.075,2.4,.526,0xe7ae69,b.wood());
}

// Four corner posts carry the whole span. No walls, shutters or sills across
// the approach to the beds. The parked trucks, gates and people share +.055.
function garageCanopy(b:Batch,front:Facade,span:number,depth:number){
  const tin=0x4a827e,trim=0x345454,timber=0xc68d53,steel=0x424947;
  const post=span/2-.45,run=span/2+1.08,mid=-depth/2,cover=depth+2.24;
  const eave=7.27,rise=2.71,peak=eave+rise,slope=Math.atan2(rise,run);
  const length=hypot(run,rise),top=(u:number)=>peak-abs(u)*rise/run;
  const frames=[.45,depth/3,2*depth/3,depth-.45];
  front.box(0,-.034,mid,span,.148,depth,0x706c61);
  const w=span/8,d=depth/4;
  for(let i=0;i<8;i++)for(let j=0;j<4;j++){
    front.top((i-3.5)*w,.055,-(j+.5)*d,w-.019,d-.019,0xbdbfb9,concrete,.97+.06*b.r());
  }
  for(const s of [-1,1]){
    const u=s*post;
    for(const v of [.45,depth-.45]){
      front.box(u,3.46,-v,.557,6.89,.557,timber,b.wood());
      front.box(u,.54,-v,.79,1.03,.79,steel,sheet);
      front.box(u,1.07,-v,.791,.15,.79,brass);
      front.box(u,5.98,-v,.657,.21,.657,trim);
      front.box(u,6.38,-v,.681,.59,.681,oak,b.wood());
      front.box(u-s*.812,5.739,-v,2.228,.287,.279,oak,b.wood(),-s*.76);
    }
    // Longitudinal bearers, standing seam roof and overhanging gutters.
    front.box(u,6.89,mid,.449,.566,depth+.67,timber,b.wood());
    front.box(s*run/2,eave+rise/2,mid,length+.16,.218,cover,tin,white,-s*slope);
    front.box(s*run,eave-.08,mid,.24,.306,cover+.18,trim);
    front.box(s*run,eave+.097,mid,.3,.085,cover+.22,cream);
    for(const end of [-1,1]){
      const edge=mid+end*cover/2;
      front.box(s*run/2,eave+rise/2-.11,edge,length+.29,.44,.211,trim,white,-s*slope);
      front.box(s*run/2,eave+rise/2-.052,edge+end*.114,length+.26,.198,.06,cream,white,-s*slope);
    }
  }
  front.box(0,peak+.091,mid,.584,.253,cover+.344,trim);
  // Open timber trusses in place of a solid gable. Leave the centre of
  // the front truss free for the wooden nameboard.
  for(const v of frames){
    front.box(0,6.788,-v,span,.43,.388,timber,b.wood());
    front.box(0,6.554,-v,span+.056,.096,.451,edge,b.wood());
    front.box(0,8.22,-v,.282,3.09,.239,timber,b.wood());
    for(const s of [-1,1]){
      front.box(s*run/2,eave+rise/2-.241,-v,length-.19,.322,.299,oak,b.wood(),-s*slope);
      for(let j=1;j<=4;j++){
        const u=j*post/4,h=top(u)-.335-6.79,step=post/4;
        front.box(s*u,6.79+h/2,-v,.216,h,.21,timber,b.wood());
        front.box(s*(u-step/2),6.79+h/2,-v,hypot(step,h),.214,.215,timber,b.wood(),s*Math.atan2(h,step));
      }
    }
  }
  // A wheel suspended from the open end truss.
  const hub=8.69;
  relief(b,front,0,hub,-.337,.72,.72,.248,0x332f2c,24);
  relief(b,front,0,hub,-.09,.516,.516,.11,cream,20);
  relief(b,front,0,hub,.019,.424,.424,.058,trim,20);
  for(let j=0;j<3;j++){
    const a=j*2*PI/3-PI/2;
    front.box(.234*cos(a),hub+.234*sin(a),.079,.416,.107,.064,brass,white,a);
  }
  relief(b,front,0,hub,.106,.153,.153,.061,cream,12);
  const low=b.count();
  roofSkin(b,front,run,eave,rise,cover,tin,false,mid);
  for(const s of [-1,1]){
    for(const v of [.45,depth-.45]){
      const u=s*post;
      for(const y of [1.326,5.183,6.164]){
        front.box(u,y,-v,.689,.157,.684,steel);
        for(const j of [-1,1])front.box(u+.181*j,y,-v+.35,.078,.078,.043,brass,white,PI/4);
      }
      for(const k of [-1,1]){
        for(let i=0;i<3;i++)front.box(u,.297+.238*i,-v+k*.396,.67,.11,.014,brass,white,.258*s);
      }
    }
    for(let j=1;j<=6;j++){
      const u=s*j*run/7;
      front.box(u,top(u)-.181,mid,.17,.152,cover-.19,0x947357,b.wood(),-s*slope);
    }
    for(const v of frames)for(let j=1;j<=4;j++){
      front.box(s*j*post/4,6.79,-v,.304,.406,.422,steel);
    }
  }
  return low;
}

// The surrounding shells are built here, separate from the GLB proxies.
function shopShell(b:Batch,shop:Store,bounds:number[],front:Facade,nx:number,nz:number){
  const [x0,z0,x1,z1]=bounds,cx=(x0+x1)/2,cz=(z0+z1)/2;
  const {trim,tin,rise}=shop,eave=eaves(shop);
  const w=x1-x0,d=z1-z0,span=nx?d:w,depth=nx?w:d;
  const width=w+1.03,run=d/2+.62;
  front.box(0,.16,-depth/2,span+.7,.32,depth+.7,edge);
  for(const [x,z,sx,sz,len] of [[cx,z0,0,-1,w],[cx,z1,0,1,w],[x0,cz,-1,0,d],[x1,cz,1,0,d]]){
    const f=b.facade(x,z,sx,sz),street=sx===nx&&sz===nz;
    shellWall(b,shop,sx,sz,f,eave,street,len);
    if(!sx)continue;
    const gable=shop.kind==='pets'?0x954f34:trim;
    b.quad([f.point(-run,eave-.07,.167),f.point(run,eave-.07,.167),f.point(.01,eave+rise,.167),f.point(-.01,eave+rise,.167)],gable);
    const boards=Math.ceil(run/.358);
    for(let i=-boards;i<boards;i++){
      const a=i*run/boards,d=(i+1)*run/boards-.009;
      const at=(u:number)=>eave+.01+rise*(1-abs(u)/run);
      b.quad([f.point(a,eave-.035,.184),f.point(d,eave-.035,.184),
        f.point(d,at(d),.184),f.point(a,at(a),.184)],gable,b.wood(),1.05+.38*b.r(),true);
    }
    f.box(0,eave,.207,run*2,.215,.24,oak,b.wood());
    f.box(0,eave+rise*.48,.239,.19,rise,.192,oak,b.wood());
    for(const side of [-1,1]){
      const pitch=-side*Math.atan2(rise,run);
      f.box(side*run*.5,eave+rise*.5,.495,hypot(run,rise)+.16,.302,.187,cream,b.wood(),pitch);
      f.box(side*run*.5,eave+rise*.5+.145,.502,hypot(run,rise)+.18,.113,.243,tin,b.wood(),pitch);
      f.box(side*run*.5,eave+rise*.5-.185,.433,hypot(run,rise)+.128,.134,.212,oak,b.wood(),pitch);
      f.box(side*run*.187,eave+rise*.3,.254,hypot(run*.375,rise*.6),.17,.173,oak,b.wood(),-pitch*1.43);
    }
  }
  const end=b.facade(cx,cz,1,0);
  for(const side of [-1,1]){
    const pitch=-side*Math.atan2(rise,run),len=hypot(run,rise);
    end.box(side*run*.5,eave+rise*.5,0,len+.18,.254,width,tin,white,pitch);
    end.box(side*run,eave-.081,0,.18,.269,width,edge,b.wood());
  }
  end.box(0,eave+rise+.139,0,.344,.18,width+.267,iron);
  const awning=1.486;
  front.box(0,3.587,awning/2,span-.293,.183,awning,tin,sheet);
  for(const side of [-1,1]){
    const u=side*(span*.5-.345);
    front.box(u,1.83,.406,.242,3.416,.218,oak,b.wood());
    front.box(u,.526,.406,.348,.672,.334,trim,b.wood());
    front.box(u,3.042,.806,.159,.17,.932,oak,b.wood());
    front.box(u,3.211,1.073,.192,.673,.196,oak,b.wood());
    front.box(u-side*.405,3.014,.416,1.079,.152,.161,oak,b.wood(),-side*.771);
    for(const y of [.408,.85,2.717]){
      front.box(u,y,.406,.358,.095,.346,iron);
      front.box(u,y,.583,.066,.066,.031,brass,white,PI/4);
    }
    front.box(u,.953,.406,.317,.071,.293,cream,b.wood());
  }
  front.box(0,3.452,awning,span-.293,.396,.156,trim,b.wood());
  front.box(0,3.683,awning,span-.234,.129,.165,trim,b.wood());
  for(const s of [-1,1]){
    const len=span/2-2.04,u=s*(1.88+len/2);
    front.box(u,3.649,awning+.084,len,.066,.061,cream,b.wood());
    front.box(u,3.282,awning+.063,len,.054,.061,brass);
    for(let k=0;k<3;k++){
      const j=u+s*(k-1)*len*.413;
      front.box(j,3.464,awning+.095,.145,.369,.054,iron);
      for(const y of [3.373,3.552])front.box(j,y,awning+.137,.06,.06,.032,brass,white,PI/4);
    }
  }

  return {eave,run,rise,width,end};
}

export function storefront(b:Batch,shop:Shop,layout:Valley,names:Models){
  const {kind,name}=shop,node=entrance(shop);
  names['Building_'+name].visible=false;
  if(names['Detail_'+name])names['Detail_'+name].visible=false;
  const bounds=layout.buildings_minxy_maxxy[kind];
  const [x0,z0,x1,z1]=bounds,cx=(x0+x1)/2,cz=(z0+z1)/2;
  const door=layout.nodes[node],w=x1-x0,d=z1-z0;
  const nx=door.x===x0?-1:0,nz=door.y===z0?-1:door.y===z1?1:0;
  const front=b.facade(door.x,door.y,nx,nz),span=nx?d:w;
  if(kind==='garage')return garageCanopy(b,front,span,w);
  const {trim,tin}=shop;
  const parts=shopShell(b,shop,bounds,front,nx,nz);
  landmark(b,shop,front,bounds);
  const low=b.count();
  const {eave,run,rise,width,end}=parts;
  roofSkin(b,end,run,eave,rise,width,tin,kind==='pets'||kind==='prize');

  emptyRoom(b,front,span,nx?w:d,eave);
  for(const side of [-1,1]){
    if(nx===side)continue;
    const f=b.facade(cx+side*w/2,cz,side,0);
    f.box(0,eave+.827,.388,1.26,.877,.104,cream);
    f.panel(0,eave+.827,.466,1.06,.734,trim,planks);
  }
  for(const offset of shopWindows[kind]){
    const u=(nz||1)*offset;
    front.box(u,1.27,.267,1.972,.126,.273,oak,b.wood());
    front.box(u,1.225,.275,1.914,.052,.251,trim,b.wood());
    for(const side of [-1,1]){
      shutter(b,front,u+side*1.08,trim);
      front.box(u+side*.632,1.144,.274,.127,.21,.186,oak,b.wood());
    }
    flowerBox(b,front,u,trim,shop.petals);
  }
  for(const side of [-1,1]){
    front.box(1.32*side,1.632,.163,.232,2.67,.238,cream,b.wood());
    front.box(1.25*side,1.563,.259,.087,2.53,.161,trim,b.wood());
    for(const y of [.48,2.723])front.box(1.326*side,y,.293,.239,.159,.078,trim,b.wood());
    front.box((span/2-.328)*side,3.191,.889,.225,.51,.225,oak);
    front.box((span/2-.328)*side,3.15,.684,.12,.104,1.261,oak);
    const lamp=1.56*side;
    front.box(lamp,2.405,.211,.184,.526,.149,iron);
    front.box(lamp,2.401,.415,.229,.375,.206,0xffbd45,white,0,4.2);
    front.panel(lamp,2.405,.521,.139,.366,0xffec96,white,6);
    for(const s of [-1,1]){
      front.box(lamp+s*.116,2.403,.511,.033,.395,.037,iron);
      front.box(lamp,2.403+s*.211,.406,.306,.064,.273,iron);
    }
    front.box(lamp,2.404,.523,.242,.024,.025,brass);
    front.box(lamp,2.654,.397,.164,.043,.15,brass);
    front.box(lamp,2.721,.329,.059,.15,.26,iron);
  }
  front.box(0,2.88,.186,2.863,.175,.23,cream,b.wood());
  front.box(0,3.216,.141,2.443,.514,.153,trim,b.wood());

  return low;
}
