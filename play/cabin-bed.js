import * as T from './vendor/three.module.min.js';
import {RoundedBoxGeometry} from './vendor/RoundedBoxGeometry.js';
import {floor,fixture,group,mesh,box,board,lathe,oval,contact,print,wood,lamp} from './cabin-kit.js';

const {PI,sin,cos,abs}=Math;
const {oak,edge,walnut,honey}=wood;

// One cloth print for the thrown blanket, ticking and pillowcases.
// The woven stars follow the bends of the cloth down both sides.
function linen(c){
  const cream='#e7d4ac',green='#48675c',gold='#d9a663',red='#a94d38';
  function rect(color,x,y,w,h){c.fillStyle=color;c.fillRect(x,y,w,h)}
  function ribbon(y,h,color){rect(color,0,y,1024,h)}
  function diamond(x,y,r,color){
    c.beginPath();c.moveTo(x,y-r);c.lineTo(x+r,y);c.lineTo(x,y+r);c.lineTo(x-r,y);
    c.fillStyle=color;c.fill();
  }
  ribbon(0,1024,cream);
  ribbon(0,448,red);
  for(const side of [1,-1]){
    c.save();
    if(side===-1){c.translate(0,448);c.scale(1,-1)}
    ribbon(16,8,gold);ribbon(32,3,cream);ribbon(54,48,green);
    ribbon(50,5,cream);ribbon(101,5,cream);ribbon(115,3,gold);
    for(let x=0;x<=1024;x+=32)diamond(x,78,10,cream);
    for(let x=0;x<1024;x+=12)rect(cream,x,128,7,2);
    c.restore();
  }
  for(let x=0;x<=1024;x+=128){
    diamond(x,224,16,gold);
    c.save();c.translate(x+64,224);
    for(let i=0;i<8;i++){
      c.rotate(PI/4);
      diamond(0,36,19,cream);
    }
    diamond(0,0,19,gold);diamond(0,0,10,green);
    c.restore();
  }
  for(const y of [528,728]){
    ribbon(y,15,green);ribbon(y-8,4,green);ribbon(y+19,4,green);
    for(let x=0;x<1024;x+=12)rect(gold,x,y+6,8,3);
  }
  for(const x of [36,981]){
    rect(green,x,476,7,312);
    for(let y=481;y<780;y+=6)rect('#b67746',x<512?x+12:x-9,y,3,4);
  }
  // Darken the ticking under the pillows and the folded edge.
  for(const y of [483,779]){
    const shade=c.createLinearGradient(0,y,0,y<512?577:674);
    shade.addColorStop(0,'#411708bd');shade.addColorStop(.67,'#74372039');shade.addColorStop(1,'#71331700');
    ribbon(460,337,shade);
  }
  for(const x of [90,934]){
    rect('#ce7147',x-20,800,40,224);
    for(const dx of [-34,29])rect('#b04c2d',x+dx,800,5,224);
  }
  // Thin sun-bleached wool, patched with checks cut from an old shirt.
  for(const [x,y,r] of [[132,158,179],[671,294,185],[912,118,149],[437,654,112],[665,959,114]]){
    const wash=c.createRadialGradient(x,y,0,x,y,r);
    wash.addColorStop(0,'#ebcd9573');wash.addColorStop(1,'#ebcd9500');
    rect(wash,x-r,y-r,2*r,2*r);
  }
  function patch(x,y,w,h,rot,dye,thread,pattern){
    c.save();c.translate(x,y);c.rotate(rot);c.translate(-w/2,-h/2);
    rect('#4c2b1b99',-2,2,w+5,h+3);rect(dye,0,0,w,h);
    if(pattern==='dots'){
      for(let i=18;i<w-7;i+=32)for(let j=16;j<h-8;j+=31){
        c.beginPath();c.arc(i,j,6,0,2*PI);c.fillStyle='#f7de9d';c.fill();
      }
    }else{
      for(let i=7;i<w-8;i+=17)rect('#f8d7a544',i,0,7,h);
      for(let i=7;i<h-8;i+=17)rect('#44281730',0,i,w,7);
    }
    c.lineCap='round';
    if(pattern==='smile'){
      // Two crossed stitches and a button on the largest patch.
      c.lineWidth=8;c.strokeStyle=thread;
      c.beginPath();c.moveTo(55,40);c.lineTo(77,61);c.moveTo(77,39);c.lineTo(55,61);
      c.moveTo(60,85);c.quadraticCurveTo(94,128,137,80);c.stroke();
      c.fillStyle=thread;c.beginPath();c.arc(129,47,16,0,2*PI);c.fill();
      for(const dx of [-6,6])rect(dye,126+dx,44,6,6);
    }
    for(const s of [0,1]){
      c.beginPath();
      for(let i=6;i<w;i+=13){c.moveTo(i-2,h*s-5);c.lineTo(i+sin(i),h*s+5)}
      for(let j=8;j<h;j+=13){c.moveTo(w*s-5,j);c.lineTo(w*s+5,j-3*cos(j))}
      c.lineWidth=6;c.strokeStyle='#45241477';c.stroke();
      c.lineWidth=3;c.strokeStyle=thread;c.stroke();
    }
    c.restore();
  }
  patch(264,196,194,145,-.19,'#447786','#ffe4af','smile');
  patch(773,265,151,160,.24,'#e3ab56','#54352d','dots');
  patch(510,351,126,81,-.10,'#69362e','#efd6a1');
  patch(837,621,89,29,.07,'#baa580','#775033');
  for(let i=0;i<1024;i+=4){
    rect('#fffccf24',i,0,1,1024);ribbon(i,1,'#4c240d16');
  }
}

// A bent coil pokes through the torn ticking on the aisle side. Keep its
// free end off the mattress so the usable top remains clear.
function burstSpring(g){
  const tear=group(g,'BurstSpring',-1.187,.609,.06);
  oval(tear,0x4a2d26,0,0,0,.018,.075,.211);
  for(const [z,y,r] of [[.165,.008,.061],[.104,.035,.056],[-.141,-.009,.069],[-.083,.032,.044]]){
    oval(tear,0xeed5ab,-.026,y,z,r*1.21,r,r);
  }
  const wire=[];
  for(let i=0;i<=48;i++){
    const t=i/48,a=t*7*PI,r=.079+.016*cos(2*PI*t);
    wire.push(new T.Vector3(.05-.386*t+.03*sin(a),.185*t*t+r*sin(a),-.16*t+r*cos(a)));
  }
  const spring=new T.TubeGeometry(new T.CatmullRomCurve3(wire),72,.014,6);
  mesh(tear,spring,0x48312d);
  oval(tear,0xb3693d,...wire.at(-1).toArray(),.017);
}

function bedding(g){
  const cloth=print(1024,1024,linen);
  const ticking=new RoundedBoxGeometry(2.39,.28,3,2,.115);
  const {position:p,uv}=ticking.attributes;
  for(let i=0;i<p.count;i++)uv.setXY(i,.5+p.getX(i)/2.41,1-(632+97*p.getZ(i))/1024);
  mesh(g,ticking,cloth,0,.605,-.04);
  burstSpring(g);

  // Pinched corners, a bulging centre and little creases in each end seam.
  for(const s of [-1,1]){
    const pillow=new T.BoxGeometry(2,2,2,16,1,10);
    const {position:v,uv:tex}=pillow.attributes;
    function form(u,t){
      const corner=u*u*t*t;
      return new T.Vector3(.55*u*(1-.085*t*t+.05*corner),.008*sin(5*u+2*t),.358*t*(1-.09*u*u+.06*corner));
    }
    for(let i=0;i<v.count;i++){
      const u=v.getX(i),t=v.getZ(i),pt=form(u,t);
      const puff=((1-u*u)*(1-t*t))**.42;
      pt.y+=v.getY(i)*(.012+puff*(.147+.023*sin(14*t+s)*u**4+.012*cos(17*u)*t**4));
      v.setXYZ(i,pt.x,pt.y,pt.z);
      tex.setXY(i,.5+.49*u,1-(913+104*t)/1024);
    }
    pillow.computeVertexNormals();
    const o=group(g,'Pillow',.579*s,.876,-1.117+.02*s);
    o.rotation.set(.24+.04*s,.059*s,-.015*s);
    mesh(o,pillow,cloth);
    const seam=[];
    for(const [u,t] of [[1,1],[-1,1],[-1,-1],[1,-1]]){
      for(let j=0;j<8;j++)seam.push(u===t?form(u*(1-j/4),t):form(u,t*(1-j/4)));
    }
    mesh(o,new T.TubeGeometry(new T.CatmullRomCurve3(seam,true),48,.014,5,true),0xab7956);
  }

  // The blanket wraps over the end of the mattress. Keep the central
  // standing area flat at the height used by cabinObstacles.
  const folds=[
    [.81,.732],[.70,.738],[.68,.775],[.68,.841],[.71,.906],[.75,.93],
    [.8,.935],[.91,.935],[1.01,.935],[1.13,.935],[1.24,.935],[1.36,.935],
    [1.42,.927],[1.47,.908],[1.501,.851],[1.51,.765],[1.514,.685],[1.521,.616],
    [1.508,.594],[1.48,.606],[1.46,.707],
  ];
  const drop=[[1.08,0],[1.15,.016],[1.204,.069],[1.227,.148],[1.236,.245],[1.247,.336],[1.23,.354],[1.206,.339]];
  const across=[...drop.slice().reverse().map(([x,h])=>[-x,h]),...Array.from({length:23},(_,i)=>[(i-11)*.09,0]),...drop];
  const clothGeo=new T.PlaneGeometry(1,1,across.length-1,folds.length-1);
  const a=clothGeo.attributes;
  let len=0;
  for(let row=0;row<folds.length;row++){
    const [z,y]=folds[row];
    if(row)len+=Math.hypot(z-folds[row-1][0],y-folds[row-1][1]);
    for(let j=0;j<across.length;j++){
      const i=row*across.length+j,[x,h]=across[j];
      const wave=sin(17*x+.7*z)+.4*sin(28*x-3*z);
      const edgeDrop=Math.min(1,Math.max(0,abs(x)-.26)*1.1);
      const fold=Math.min(1,Math.max(0,(.935-y)*4));
      a.position.setXYZ(i,x+.045*h*sin(19*z),y-h*(1-.72*fold)+.012*edgeDrop*wave,z+.019*fold*wave+.023*sin(3*x));
      const u=.5+Math.sign(x)*(abs(x)+h*.74)/3.08;
      a.uv.setXY(i,u,1-Math.min(440,6+len*297)/1024);
    }
  }
  clothGeo.computeVertexNormals();
  mesh(g,clothGeo,cloth);
  // Tie short bundles to the hem, following the ripple of the last row.
  for(let j=8;j<=30;j+=2){
    if(j===12||j===22||j===24)continue;
    const k=18*across.length+j;
    const {x,y,z}=new T.Vector3().fromBufferAttribute(a.position,k);
    lathe(g,0xe3c898,x,y,z,[[0,-.087],[.025,-.084],[.009,-.032],[.014,-.024],[.014,-.015],[.009,-.012],[.009,.017]],7)
      .rotation.z=.16*sin(j);
  }
}

function headboard(g){
  const z=-1.59;
  // A shallow bowed crest over a pine-tree marquetry panel. All relief
  // faces the room so the back clears the sash and curtain.
  const rail=board(g,oak,0,.803,z+.099,2.5,.134,.086);
  const arch=(r,y,base,color,depth)=>{
    const shape=new T.Shape();
    shape.moveTo(-r,base);shape.lineTo(r,base);shape.lineTo(r,y);
    shape.bezierCurveTo(.65*r,y,.55*r,y+.27,0,y+.27);
    shape.bezierCurveTo(-.55*r,y+.27,-.65*r,y,-r,y);
    shape.closePath();
    const thick=depth>.11?.016:depth;
    const relief=new T.ExtrudeGeometry(shape,{depth:thick,curveSegments:9,bevelSegments:1,bevelSize:.014,bevelThickness:.012});
    if(color.map){
      const {position:p,uv}=relief.attributes;
      for(let i=0;i<p.count;i++)uv.setXY(i,.5+.47*p.getX(i)/r,.985-.101*(p.getY(i)-base));
    }
    mesh(g,relief,color,0,0,z-.064+depth-thick);
  };
  arch(1.285,1.527,.375,walnut,.102);
  arch(1.255,1.486,.53,0xaf7147,.123);
  arch(1.202,1.444,.58,edge,.137);
  arch(1.173,1.416,.65,rail.material,.152);
  for(const [x,h] of [[-.37,.295],[.37,.295],[0,.441]]){
    const shape=new T.Shape([[0,1],[.25,.59],[.13,.59],[.36,.27],[.22,.27],[.465,0],[-.465,0],[-.22,.27],[-.36,.27],[-.13,.59],[-.25,.59]].map(([u,v])=>new T.Vector2(u*h,v*h)));
    const fir=new T.ExtrudeGeometry(shape,{depth:.017,bevelSegments:1,bevelSize:.006,bevelThickness:.005});
    mesh(g,fir,x===0?0x81442d:0x855234,x,1.134,z+.098);
  }
  // A pale offcut spans the split in the right-hand panel.
  board(g,walnut,.895,1.164,z+.102,.014,.507,.009,0).rotation.z=-.21;
  board(g,0xd69d67,.875,1.251,z+.115,.478,.137,.029,.006).rotation.z=.096;
  for(const s of [-1,1])peg(g,.875+s*.166,1.251+s*.016,z+.129);
}
function peg(g,x,y,z){
  lathe(g,0x603621,x,y,z,[[.027,0],[.026,.008],[.023,.012],[0,.012]],8).rotation.x=PI/2;
}

function nightstand(parent){
  const g=fixture(parent,'Nightstand');
  contact(g,0,floor+.003,0,.94,.88);
  // Flipped shipping crate. Even the 'this way up' stamp points down.
  const old=0x935535,newer=0xd3995c;
  for(const s of [-1,1]){
    for(const z of [-.19,.19])board(g,edge,.197*s,.45+floor/2,z,.084,.9-floor,.081,.007);
    for(let i=0;i<6;i++){
      const y=.088+i*.136;
      board(g,i===3?newer:old,0,y,s*.219,.516,.115,.042,.005);
      board(g,i%3===0?oak:newer,s*.245,y,0,.033,.115,.411,.005);
    }
    for(const y of [floor+.055,.812]){
      board(g,oak,0,y,s*.253,.574,.11,.031,.006);
      board(g,old,s*.272,y,0,.033,.11,.491,.005);
    }
    const brace=board(g,newer,0,.407,s*.251,.095,.76,.027,.008);
    brace.rotation.z=-.56*s;
    if(s>0)for(const y of [.128,.693])peg(g,(y-.407)*.627,y,.264);
  }
  for(let i=-1;i<=1;i++)board(g,i?oak:newer,i*.19,.885,0,.184,.05,.55,.006);
  for(const z of [-.075,.075]){
    box(g,0x512e1c,-.263,.43,z,.005,.204,.032,0);
    for(const s of [-1,1])box(g,0x512e1c,-.263,.362,z+.029*s,.005,.105,.031,0).rotation.x=s*.735;
  }
  box(g,0x512e1c,-.263,.57,0,.005,.029,.3,0);
  lamp(g,0,.91,0);
}

export function bed(parent){
  const g=fixture(parent,'Bed');
  contact(g,0,floor+.004,0,4.22,4.72,.83);
  board(g,walnut,0,.386,0,2.46,.15,3.12);
  for(const s of [-1,1]){
    board(g,edge,s*1.233,.362,0,.117,.24,3.14);
    board(g,oak,s*1.285,.376,0,.039,.15,3.032);
    board(g,honey,s*1.276,.479,0,.066,.031,3.032);
    for(const [z,top] of [[-1.59,1.573],[1.526,.507]]){
      const x=s*1.285;
      board(g,walnut,x,.123+floor/2,z,.151,.246-floor,.151);
      board(g,oak,x,.08,z,.166,.068,.166);
      board(g,edge,x,(top+.176)/2,z,.173,top-.176,.175,.022);
      board(g,oak,x,(top+.203)/2,z+.084,.099,top-.263,.023);
      board(g,honey,x,top-.024,z,.19,.059,.19);
      lathe(g,oak,x,top,z,[[.091,0],[.08,.029],[.042,.055],[.078,.085],[.089,.126],[.068,.169],[.042,.19],[0,.202]],12);
      lathe(g,walnut,x,top,z,[[.05,.04],[.057,.047],[.057,.062],[.047,.07]],12);
    }
  }
  board(g,edge,0,.361,1.529,2.483,.265,.138);
  board(g,oak,0,.36,1.593,2.34,.166,.044);
  board(g,honey,0,.477,1.562,2.395,.052,.097);
  for(const s of [-1,1])peg(g,s*1.081,.36,1.615);
  headboard(g);
  bedding(g);
  nightstand(parent);
}
