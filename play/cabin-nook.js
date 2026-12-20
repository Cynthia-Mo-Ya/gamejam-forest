import * as T from './vendor/three.module.min.js';
import {floor,fixture,group,mesh,box,board,lathe,contact,metal,print,wood,rod,oval} from './cabin-kit.js';

const {PI,sin,abs}=Math;
const {oak,edge,walnut,honey}=wood;
const brass=metal(0x976344),iron=metal(0x413832),teal=0x48756b,ivory=0xffe2a0;

// Continuous piping around the rounded profile of a cushion or arm.
function welt(g,m,x,y,z,w,h,r,thickness,horizontal=false){
  const path=new T.Path(),a=w/2,b=h/2;
  path.moveTo(-a+r,-b);
  for(const [u,v,start] of [[a-r,-b+r,-.5],[a-r,b-r,0],[-a+r,b-r,.5],[-a+r,-b+r,1]]){
    path.absarc(u,v,r,start*PI,(start+.5)*PI,false);
  }
  const points=path.getPoints(3).map(p=>new T.Vector3(p.x,p.y,0));
  const line=new T.CatmullRomCurve3(points.slice(0,-1),true);
  const thread=mesh(g,new T.TubeGeometry(line,48,thickness,5,true),m,x,y,z);
  if(horizontal)thread.rotation.x=PI/2;
  return thread;
}

function chair(parent){
  const g=fixture(parent,'Chair');
  const hide=0x9a4c32,seam=0xce8953;
  contact(g,0,floor+.004,.01,2.56,2.34,.92);
  for(const x of [-.552,.552])for(const z of [-.50,.49]){
    lathe(g,walnut,x,floor,z,[[.061,0],[.063,.036],[.047,.084],[.075,.178],[.079,.251]],10);
    lathe(g,brass,x,floor+.023,z,[[.064,0],[.064,.029]],10);
  }
  board(g,walnut,0,.234,0,1.374,.101,1.241,.035);
  board(g,honey,0,.264,0,1.384,.028,1.251,.012);
  box(g,0x803722,0,.411,0,1.395,.309,1.288,.088);
  box(g,hide,0,.427,-.607,1.26,.202,.113,.05);
  // The front rail split long ago. Someone nailed it back with a fence offcut.
  board(g,0xb98150,.213,.404,-.676,.691,.126,.028,.006).rotation.z=-.065;
  for(const x of [-.063,.457])oval(g,iron,x,.412,-.694,.016,.016,.007);

  // Press the upholstery inward around each button. The pleats run from
  // the button towards the corners of its individual diamond.
  box(g,0x883c27,0,.91,.52,1.42,.83,.277,.124);
  const tuft=new T.PlaneGeometry(1.258,.652,40,22);
  const v=tuft.attributes.position;
  for(let i=0;i<v.count;i++){
    const x=v.getX(i),y=v.getY(i);
    const dx=x-.31*Math.round(x/.31),dy=y-.115*Math.sign(y);
    const crease=Math.exp(-135*(dx*dx+dy*dy));
    const indent=crease*(.046+.025*Math.exp(-65*abs(abs(dx)-abs(dy))));
    const edge=1-(x/.63)**8,round=1-(y/.326)**6;
    v.setXYZ(i,x,y,-.035+.108*round*edge-indent-.122*y);
  }
  tuft.computeVertexNormals();
  mesh(g,tuft,hide,0,.963,.342).rotation.y=PI;
  for(const y of [-.115,.115])for(let i=-1;i<=1;i++){
    oval(g,0x76311e,.31*i,.963+y,.328+.12*y,.03,.03,.021);
    oval(g,seam,.31*i,.965+y,.314+.12*y,.016,.016,.011);
  }
  welt(g,seam,0,.952,.379,1.294,.687,.097,.012).rotation.x=.105;

  // Seat height .775 m, with rolled bolsters framing the free landing area.
  box(g,0x184845,0,.634,-.137,1.053,.148,1.027,.072);
  box(g,teal,0,.677,-.15,1.041,.196,1.031,.096);
  welt(g,0x9dca9e,0,.698,-.15,1.035,1.024,.118,.011,true);
  for(const s of [-1,1]){
    const x=s*.591;
    box(g,0x8f3a21,x,.672,-.008,.249,.476,1.118,.107);
    box(g,hide,x,.863,-.05,.287,.294,1.21,.143);
    box(g,0x92361f,x,.736,-.617,.246,.497,.092,.046);
    welt(g,seam,x,.738,-.664,.215,.445,.094,.009);
    if(s>0){
      // Stuffing bursts out through a split in one arm, with the last few
      // stitches just holding the leather together.
      oval(g,0x492a24,x,.831,-.67,.093,.137,.014);
      for(const [u,v,r] of [[-.018,.818,.074],[.068,.856,.068],[.018,.914,.08],[-.066,.89,.054],[.048,.787,.04]]){
        oval(g,0xffe4b1,x+u,v,-.705,r,r*.87,r);
      }
      for(let j=0;j<3;j++)rod(g,ivory,[x-.051,.615+j*.04,-.67],[x+.044,.642+j*.04,-.67],.008);
    }else{
      const patch=group(g,'SeatPatch',x,.683,-.67);
      patch.rotation.z=-.16;
      box(patch,0x40675f,0,0,0,.181,.171,.014);
      for(const s of [-1,1])for(let i=-1;i<=1;i++)
        box(patch,ivory,s*.066,i*.052,.009,.04,.009,.005,0);
    }
  }
  const mend=group(g,'SeatMend',.306,.775,-.382);
  mend.rotation.y=.24;
  box(mend,0xcea054,0,0,0,.239,.007,.193,.003);
  for(const s of [-1,1])for(let j=-2;j<=2;j++)
    box(mend,walnut,j*.043,.005,s*.076,.007,.003,.039,0);
  throwPillow(g);
}

function throwPillow(parent){
  const p=group(parent,'PineCushion',-.198,.987,.167);
  p.rotation.set(.24,-.19,.116);
  const fabric=print(256,256,c=>{
    c.fillStyle='#f7c872';c.fillRect(0,0,256,256);
    for(let v=0;v<256;v+=4){
      c.fillStyle='#68332120';c.fillRect(0,v,256,1);
      c.fillStyle='#fff7c947';c.fillRect(v,0,1,256);
    }
    for(const x of [34,48,204,218]){
      c.fillStyle='#ae3923';c.fillRect(x,0,5,256);
    }
    for(const [x,y,size] of [[128,69,1],[83,121,.56],[173,121,.56]]){
      c.save();c.translate(x,y);c.scale(size,size);c.fillStyle='#1e524a';
      c.fill(new Path2D('M0 0L25 42H13L37 71H24L47 102H6V117H-6V102H-47L-24 71H-37L-13 42H-25Z'));c.restore();
    }
  });
  const geo=new T.BoxGeometry(2,2,2,14,12,1);
  const a=geo.attributes.position;
  for(let i=0;i<a.count;i++){
    const u=a.getX(i),v=a.getY(i);
    a.setXYZ(i,.287*u*(1-.06*v*v),.224*v*(1-.046*u*u),a.getZ(i)*(.016+.109*((1-u*u)*(1-v*v))**.53));
  }
  geo.computeVertexNormals();
  mesh(p,geo,fabric);
  welt(p,0xbc472c,0,0,0,.573,.451,.032,.011);
}

// Bound paper blocks, recessed from the covers and rounded spines. Reuse
// the same bindings for the few books left in the crates.
const bindings=[0x395952,0xad4c35,0x39495b,0xaf7339,0x798661];
function book(g,x,y,z,w,h,index,angle=0){
  const v=group(g,'Volume',x,y,z),cover=bindings[index];
  v.rotation.z=angle;
  box(v,0xffdda1,0,0,.012,w-.017,h-.024,.334,0);
  for(const side of [-1,1])box(v,cover,side*(w/2-.006),0,0,.013,h,.37,0);
  box(v,cover,0,0,-.176,w,h,.05,.022);
  for(const k of [-1,1])box(v,honey,0,k*(h*.5-.051),-.201,w*.83,.014,.006,0);
  if(index%2){
    box(v,ivory,0,.012,-.201,w*.667,.105,.007,0);
    for(let j=0;j<2;j++)box(v,edge,0,j*.032,-.206,w*.439,.009,.006,0);
  }else box(v,brass,0,.065,-.202,.052,.052,.006,0).rotation.z=PI/4;
}

// A cable spool pulled up beside the chair, with an enamel saucer and
// the stub of a candle. No extra light pass is needed.
function sideTable(parent){
  const g=fixture(parent,'SideTable');
  contact(g,0,floor+.003,0,1.19,1.19,.83);
  lathe(g,edge,0,floor,0,[[.312,0],[.334,.017],[.334,.074],[.306,.09],[0,.09]],20);
  lathe(g,oak,0,.023,0,[[.156,0],[.156,.462]],16);
  for(let i=0;i<7;i++){
    const loop=mesh(g,new T.TorusGeometry(.165,.024,5,16),i%2?0xad803e:0xbf9456,0,.084+i*.044,0);
    loop.rotation.x=PI/2+.041*sin(i*.7);
  }
  lathe(g,oak,0,.478,0,[[0,0],[.311,0],[.335,.017],[.335,.067],[.315,.074],[0,.074]],24);
  for(let i=0;i<6;i++)oval(g,iron,.24*sin(i*PI/3),.553,.24*Math.cos(i*PI/3),.018,.005,.018);
  lathe(g,teal,0,.554,0,[[.089,0],[.155,.023],[.159,.041],[.14,.041],[.115,.019],[0,.019]],20);
  lathe(g,ivory,0,.574,0,[[.076,0],[.077,.035],[.059,.058],[.062,.176],[.045,.155],[0,.154]]);
  for(let i=0;i<3;i++)oval(g,0xffedc0,.056*sin(i*2),.634,-.053*Math.cos(i*2),.022,.056+.023*i,.022);
  rod(g,iron,[0,.728,0],[.008,.768,0],.008);
  const flame=new T.MeshStandardMaterial({color:0xffdf74,emissive:0xff8c1f,emissiveIntensity:1.8});
  lathe(g,flame,0,.751,0,[[0,0],[.026,.019],[.032,.042],[.021,.067],[0,.119]],9).rotation.z=.139;
}

function tinCan(g){
  const p=group(g,'Can',-.511,1.158,0);
  lathe(p,0x68706a,0,0,0,[[.127,0],[.143,.018],[.143,.272],[.153,.283],[.133,.287],[.128,.247],[0,.247]],16);
  for(const y of [.044,.199,.23])lathe(p,iron,0,y,0,[[.143,0],[.149,.005],[.144,.013]],16);
  lathe(p,0xb84627,0,.062,0,[[.145,0],[.145,.128]],16);
  lathe(p,walnut,0,.254,0,[[.132,0],[0,0]],16);
  // Just one forlorn seedling.
  rod(p,0x66793a,[0,.235,0],[.041,.491,0],.011);
  for(const s of [-1,1]){
    const leaf=oval(p,s===1?0x829641:0x527249,.032+s*.084,.463+s*.041,0,.119,.036,.059);
    leaf.rotation.z=.369;
  }
}

// A pair of salvaged apple crates makes a low, open divider. The skewed
// upper box and diagonal back brace read from both sides of the room.
function bookcase(parent){
  const g=fixture(parent,'Bookcase');
  contact(g,0,floor+.004,0,2.41,1.12,.87);
  for(let row=0;row<2;row++){
    const crate=group(g,'Crate',row===1?.04:0,floor+row*.605,0);
    crate.rotation.y=row===1?-.042:.016;
    for(const s of [-1,1]){
      board(crate,row?0xa16a3d:oak,0,.3025+s*.273,0,1.724,.059,.504,.008);
      for(const t of [-1,1])board(crate,edge,.795*s,.305,.202*t,.085,.492,.082,.009);
      for(let i=0;i<3;i++)
        board(crate,i===row?0x9e7954:oak,.84*s,.144+.159*i,0,.047,.145,.493,.005);
      board(crate,0xb77842,0,.303+.141*s,.233,1.65,.125,.033,.008);
    }
    const brace=board(crate,row?0xa06137:0x885539,0,.301,.257,1.59,.103,.027,.004);
    brace.rotation.z=row?.277:-.277;
    for(const x of [-.795,.795])for(const y of [.098,.493])oval(crate,iron,x,y,-.247,.014,.014,.009);
    if(row===0){
      book(crate,.55,.272,0,.169,.427,0);
      book(crate,.326,.253,-.01,.149,.366,1,-.3);
      book(crate,-.31,.118,-.033,.116,.446,3,PI/2);
      book(crate,-.267,.227,-.012,.099,.37,2,PI/2);
    }else{
      book(crate,-.598,.292,-.022,.137,.446,4,.304);
      book(crate,.337,.131,-.019,.14,.378,0,PI/2);
    }
  }
  tinCan(g);
}

export function readingNook(g){
  chair(g);sideTable(g);bookcase(g);
}
