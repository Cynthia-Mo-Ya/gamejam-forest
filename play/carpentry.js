import * as T from './vendor/three.module.min.js';
import {bridgePlan,shopWindows} from './town-collision.js';
import {elevation} from './mountain.js';
import {shopEaves} from './travel.js';

// Map metres, with each facade drawn in its own right / up / outward frame.
// All siding, wood grain, shutters and window trim share one local atlas.
const cream=0xffe5ad, iron=0x433831, oak=0x86502e, edge=0x623824, brass=0xeead54;
// Layout key, GLB shell, door, siding, trim, roof, rise and eave.
const shops=[
  ['tools','ToolShop','L',0xb28c64,0x6d4736,0x634b41,2.76,shopEaves.tools],
  ['pets','PetShop','Y',0xb59a7b,0x506156,0x605249,3.19,shopEaves.pets],
  ['denim','DenimShop','I',0x899795,0x354752,0x4b5458,1.83,shopEaves.denim],
  ['garage','Garage','V'],
  ['prize','PrizeShop','Z',0xb0977c,0x514037,0x4a4e48,2.58,shopEaves.prize]
];
const white=[956,980,1,1], concrete=[535,531,195,196], cloth=[754,522,248,219];
const planks=[774,771,44,234];
// Lower left of the existing atlas. Leave a gutter around each mipmapped face.
const flagstones=[[8,520,240,112],[264,520,240,112],[8,648,240,112],[264,648,240,112]];
const tread=[8,776,288,192],steelWeb=[312,776,192,56];
const {sin,cos,PI,hypot,abs}=Math;
function random(seed){return ()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);}
let grain;
export function woodAtlas(){
  return grain??=drawAtlas();
}
function bridgeFinishes(c){
  const r=random(721);
  function patch([x,y,w,h],base,paint){
    c.save();c.translate(x,y);
    c.fillStyle=base;c.fillRect(-6,-6,w+12,h+12);
    c.beginPath();c.rect(0,0,w,h);c.clip();
    paint(w,h);c.restore();
  }
  function facet(color,...points){
    c.fillStyle=color;c.beginPath();
    for(const [x,y] of points)c.lineTo(x,y);
    c.fill();
  }
  for(const tile of flagstones)patch(tile,'#b3aba0',(w,h)=>{
    // Uneven split edges, with a pale sun-facing bevel and a recessed joint.
    const a=4+r()*10,b=5+r()*7,d=4+r()*9;
    facet('#fffdf4',[1,a],[a,1],[w-b,1],[w-1,b],[w-1,h-5],[w-d,h-1],[6,h-1],[1,h-8]);
    facet('#c9c6be',[2,h-7],[w-7,5],[w-b,1],[w-1,b],[w-1,h-5],[w-d,h-1],[6,h-1]);
    facet('#edece7',[5,a],[a,5],[w-b,4],[w-6,b],[w-5,h-10],[w-d-4,h-6],[8,h-5],[4,h-10]);
    for(let i=0;i<75;i++){
      const x=r()*w,y=r()*h,l=4+r()**3*59;
      facet(i%2?'#62574c10':'#ffffff57',[x,y],[x+l*.4,y-l*.25],[x+l,y-l*.18],[x+l*.65,y+l*.13]);
    }
    for(let i=0;i<120;i++){
      c.fillStyle=i%3?'#82756430':'#ffffffad';
      c.fillRect(w*r(),h*r(),1+4*r(),1+1.5*r());
    }
  });
  // Painted I-beams collect shade under the flanges.
  patch(steelWeb,'#b4a497',(w,h)=>{
    const shade=c.createLinearGradient(0,0,0,h);
    for(const [k,v] of [[0,'#968882'],[.22,'#ded6cf'],[.88,'#fffaf0'],[1,'#bca99e']])shade.addColorStop(k,v);
    c.fillStyle=shade;c.fillRect(0,0,w,h);
    for(let i=0;i<55;i++){
      c.fillStyle=i%2?'#71331f20':'#fff9e83d';
      c.fillRect(w*r(),h*r(),2+23*r(),1+r());
    }
  });
  patch(tread,'#98989a',(w,h)=>{
    c.fillStyle='#fcf8ec';c.fillRect(2,2,w-4,h-4);
    c.fillStyle='#d8dcdd';c.fillRect(4,4,w-6,h-6);
    for(let i=0;i<95;i++){
      const x=r()*w,y=r()*h;
      c.fillStyle=i%3?'#88705915':'#fffff631';
      c.fillRect(x,y,1+2*r(),2+28*r());
    }
    // Shallow raised lozenges alternate direction. Bake both sides of the
    // relief so distant plates filter down to a quiet midtone.
    for(let i=0;i<18;i++)for(let j=0;j<12;j++){
      const x=8+i*16,y=8+j*16,s=(i+j)%2?1:-1;
      if((i===0||i===17)&&(j===0||j===11)){
        c.fillStyle='#838689';c.beginPath();c.arc(x,y,4,0,2*PI);c.fill();
        c.fillStyle='#fff9e8';c.fillRect(x-2,y-3,4,4);
        continue;
      }
      const l=[x-5,y-5*s],t=[x+5,y+5*s];
      facet('#acb1b4',l,[x-2*s,y+2],t);
      facet('#fffdf5',l,[x+2*s,y-2],t);
    }
  });
}
function drawAtlas(){
  const canvas=document.createElement('canvas');canvas.width=canvas.height=1024;
  const c=canvas.getContext('2d'),r=random(47);
  const fill=(color,...rect)=>{c.fillStyle=color;c.fillRect(...rect)};
  fill('#fff',0,0,1024,1024);
  // Four wide planks with growth rings diverted around a knot or two.
  for(let i=0;i<4;i++){
    c.save();c.translate(0,i*128);c.beginPath();c.rect(0,0,1024,128);c.clip();
    const shade=c.createLinearGradient(0,0,0,128);
    for(const [k,v] of [[0,'#65524a'],[.063,'#c7b8a8'],[.16,'#f0e6d8'],[.89,'#fff9ef'],[.94,'#fffffa'],[1,'#896f5b']])shade.addColorStop(k,v);
    fill(shade,0,0,1024,128);
    const knot=120+r()*784,y=24+r()*80;
    for(let j=0;j<146;j++){
      const len=48+r()*940,left=r()*(1120-len)-48,row=r()*144-8;
      c.lineWidth=.4+r()*2.2;
      c.strokeStyle=r()>.4?'#62361d18':'#fffce74d';c.beginPath();
      for(let x=left;x<left+len;x+=6){
        const warp=(row-y)*.79*Math.exp(-((x-knot)**2/3700+(row-y)**2/484));
        c.lineTo(x,row+warp+1.9*sin(x*.017+row*.09)+1.3*sin(x*.032+i)+r()*.6);
      }
      c.stroke();
    }
    for(let k=3;k;k--){
      c.fillStyle='#4828142d';c.beginPath();c.ellipse(knot,y,k*7,k*2.7,-.067,0,PI*2);c.fill();
    }
    for(let j=0;j<120;j++)fill('#3d241717',1024*r(),128*r(),3+r()*38,.5+r());
    c.restore();
  }
  // Cast concrete on the garage apron. Keep the joints in the geometry.
  fill('#eeeae4',525,521,215,216);
  for(let i=0;i<3300;i++){
    fill(i%3?'#766e6028':'#ffffff78',528+r()*205,524+r()*206,1+r()*2.6,.6+r()*1.7);
  }
  fill('#f7dfbd',750,516,264,227);
  for(let i=0;i<12;i++){
    fill('#c74927a6',750+i*23,514,12,228);
    fill('#ae391c94',750,515+i*23,262,12);
  }
  for(let i=0;i<12;i++){
    fill('#eaddcc',774,768+i*20,44,20);
    fill('#9e8a76',774,768+i*20,44,4);
    fill('#fffdfa',774,785+i*20,44,2);
  }
  bridgeFinishes(c);
  const texture=new T.CanvasTexture(canvas);
  texture.colorSpace=T.SRGBColorSpace;texture.anisotropy=4;
  return texture;
}

// Keep the original indexed geometry for landmarks. Bake
// embellishments into the same buffer once; distance changes only drawRange.
function batch(scene,material,name,seed){
  const position=[],color=[],uv=[],index=[],r=random(seed);
  const c=new T.Color(),v=new T.Vector3();
  function include(mesh,skip){
    if(!mesh)return;
    mesh.updateWorldMatrix(true,false);
    const geom=mesh.geometry,offset=position.length/3;
    const attrs=geom.attributes;
    for(let i=0;i<attrs.position.count;i++){
      v.fromBufferAttribute(attrs.position,i).applyMatrix4(mesh.matrixWorld);
      position.push(v.x,v.y,v.z);c.fromBufferAttribute(attrs.color,i);
      color.push(c.r,c.g,c.b);uv.push(white[0]/1024,1-white[1]/1024);
    }
    const ids=geom.index?.array;
    for(let j=0;j<(ids?.length??attrs.position.count);j+=3){
      const a=ids?ids[j]:j,b=ids?ids[j+1]:j+1,d=ids?ids[j+2]:j+2;
      if(skip&&skip(c.fromBufferAttribute(attrs.color,a),position[(offset+a)*3+1]))continue;
      index.push(offset+a,offset+b,offset+d);
    }
    mesh.visible=false;
  }
  function wood(){
    const w=530+r()*474;
    return [9+r()*(1005-w),6+128*Math.floor(r()*4),w,116];
  }
  function quad(points,tint,patch=white,light=1){
    const [x,y,w,h]=patch,offset=position.length/3;
    c.set(tint).multiplyScalar(light);
    for(let j=0;j<4;j++){
      position.push(...points[j]);color.push(c.r,c.g,c.b);
      uv.push((x+(j===1||j===2?w:0))/1024,1-(y+(j<2?h:0))/1024);
    }
    index.push(offset,offset+1,offset+2,offset,offset+2,offset+3);
  }
  function facade(x,z,nx=0,nz=1){
    const point=(u,h,d)=>[x-96+nz*u+nx*d,h,z-64-nx*u+nz*d];
    function panel(u,h,d,w,height,col,tex=white,light=1){
      const a=u-w/2,b=u+w/2,l=h-height/2,t=h+height/2;
      quad([point(a,l,d),point(b,l,d),point(b,t,d),point(a,t,d)],col,tex,light);
    }
    function top(u,h,d,w,depth,col,tex=white,light=1){
      const a=u-w/2,b=u+w/2,l=d-depth/2,t=d+depth/2;
      quad([point(a,h,t),point(b,h,t),point(b,h,l),point(a,h,l)],col,tex,light);
    }
    function box(u,h,d,w,height,depth,col,tex=white,angle=0,light=1){
      const a=cos(angle)*w/2,b=sin(angle)*w/2,p=-sin(angle)*height/2,q=cos(angle)*height/2;
      function ring(k){
        return [point(u-a-p,h-b-q,k),point(u+a-p,h+b-q,k),point(u+a+p,h+b+q,k),point(u-a+p,h-b+q,k)];
      }
      const f=ring(d+depth/2),back=ring(d-depth/2);
      quad(f,col,tex,light);quad([back[1],back[0],back[3],back[2]],col,tex,light);
      for(let j=0;j<4;j++){
        const next=(j+1)%4;
        quad([back[j],back[next],f[next],f[j]],col,j%2?white:tex,light*(j%2?.78:.9));
      }
    }
    return {panel,top,box,point};
  }
  function finish(farCount,foundation=0){
    const g=new T.BufferGeometry();
    for(const [key,arr,size] of [['position',position,3],['color',color,3],['uv',uv,2]])g.setAttribute(key,new T.Float32BufferAttribute(arr,size));
    g.setIndex(index);g.computeVertexNormals();g.computeBoundingSphere();
    const mesh=new T.Mesh(g,material);
    // The mountain shops are authored in local building coordinates.  Keep
    // the entire shell, threshold, interior and sign on one terrain pad.
    mesh.position.y=foundation;
    mesh.castShadow=name!=='Scale';mesh.receiveShadow=true;mesh.name='Carpentry_'+name;scene.add(mesh);
    const {radius}=g.boundingSphere,center=g.boundingSphere.center.clone().add(mesh.position);
    return camera=>{
      const d=camera.position.distanceTo(center)-radius;
      mesh.visible=d<158;
      g.setDrawRange(0,d>54?farCount:g.index.count);
    };
  }
  return {include,facade,quad,finish,r,wood,count:()=>index.length};
}

// Same roof spans, ridge positions and pitch as the valley mesh. Exposed
// framing below the roof also hides the paper-thin profile at eye level.
function cabinRoof(b,bounds,color){
  const [x0,z0,x1,z1]=bounds,x=(x0+x1)/2,z=(z0+z1)/2;
  const w=x1-x0+.95,d=(z1-z0+.95)/2;
  const eave=3.35,ridge=5.7;
  const pitch=Math.atan2(ridge-eave,d),len=hypot(ridge-eave,d);
  const end=b.facade(x,z,1,0);
  for(const side of [-1,1]){
    const offset=-side*d/2,y=(eave+ridge)/2;
    const theta=side*pitch;
    end.box(offset,y+.068,0,len,.12,w,color,white,theta);
    for(let j=.16;j<w;j+=.48){
      end.box(offset,y+.14,j-w/2,len,.07,.047,color,white,theta,1.38);
    }
    end.box(-side*d,eave,0,.165,.26,w+.08,oak,b.wood());
    for(const s of [-1,1]){
      end.box(offset,y,s*(w/2+.033),len+.23,.39,.19,edge,b.wood(),theta);
      end.box(offset,y+.048,s*(w/2+.142),len+.26,.24,.045,cream,b.wood(),theta);
      // Peaked timber bracing at each gable.
      const peak=b.facade(x+s*w/2,z,s,0);
      if(side===1)peak.box(0,eave,0,2*d,.22,.23,oak,b.wood());
      const span=d*.54;
      peak.box(side*span/2,eave+.64,.07,hypot(span,1.26),.18,.16,oak,b.wood(),side*Math.atan2(1.26,span));
    }
  }
  end.box(0,ridge+.104,0,.36,.23,w+.4,edge);
  for(const s of [-1,1])end.box(0,(eave+ridge)/2,s*w/2,.25,ridge-eave,.24,oak);
}

function cabinPorch(b,entry,x,z){
  // The porch is suspended from the existing jambs. All braces fit above
  // standing height, with the original 2.4 m opening and front path clear.
  const side=b.facade(x,z);
  side.box(.831,3.279,0,2.058,.151,4.692,0x9e3821,white,-.167);
  side.box(1.841,3.126,0,.162,.292,4.85,oak);
  for(let i=-5;i<=5;i++)side.box(.819,3.377,.441*i,2.056,.066,.073,0xd96a40,white,-.167);
  entry.box(0,3.016,1.914,4.769,.088,.129,cream);
  for(const s of [-1,1]){
    side.box(.782,2.768,2.125*s,1.557,.168,.138,oak,b.wood(),.521);
    side.box(.841,3.127,2.125*s,1.896,.173,.222,oak,b.wood(),-.162);
    side.box(.831,3.266,2.37*s,2.097,.22,.115,cream,b.wood(),-.167);
    entry.box(s*2.113,2.646,.174,.253,.737,.297,oak);
    entry.box(s*2.125,2.454,.337,.21,.132,.087,iron);
    entry.box(s*2.125,2.454,.396,.072,.081,.086,brass,white,PI/4);
    entry.box(s*2.111,3.123,1.952,.242,.239,.069,iron);
    entry.box(s*2.111,3.123,1.997,.089,.089,.061,brass,white,PI/4);
    // Dark window shutters and a narrow sill at the existing openings.
    for(const offset of [-1,1]){
      const u=s*3.25+offset*1.112;
      entry.box(u,1.717,.294,.487,1.617,.157,0x244637);
      entry.panel(u,1.717,.384,.406,1.488,0x4c8461,planks);
      for(const k of [-1,1])entry.box(u,1.717+.574*k,.387,.495,.088,.058,0x254737);
    }
    entry.box(s*3.25,.921,.196,2.063,.149,.357,oak,b.wood());
  }
  // Brick courses and a vent cap over the original chimney.
  const brick=b.facade(x-1.9,z+2.8);
  for(let i=0;i<8;i++){
    const h=4.903+i*.278;
    brick.box(0,h,0,1.05,.264,1.171,[0xb75b36,0xa24c2e,0x944226][i%3],b.wood());
    const dx=i%2?.241:-.241;
    brick.panel(dx,h,.591,.032,.266,0x5e3b32);
  }
  brick.box(0,7.276,0,1.31,.227,1.392,0xe2b47c);
  brick.box(0,7.534,0,.961,.321,1.063,iron);
  brick.box(0,7.783,0,1.271,.166,1.369,0x512f24);
}

function cabinDress(b,layout,names){
  const bounds=layout.buildings_minxy_maxxy.cabin;
  const [x0,z0,x1,z1]=bounds,midX=(x0+x1)/2,midZ=(z0+z1)/2;
  // Keep just the structural wood, open door, floor, chimney and original
  // gables. The source furniture and opaque window inserts are not used.
  const structure=[0x6a3e2a,0xd9593d,0xa84d3c,0xd99652].map(k=>new T.Color(k));
  b.include(names.Building_Cabin,c=>!structure.some(k=>abs(c.r-k.r)+abs(c.g-k.g)+abs(c.b-k.b)<.016));
  const sides=[
    [b.facade(x1,midZ,1,0),z1-z0,.55,[[3.25,1.58,1.72],[-3.25,1.58,1.72]],true],
    [b.facade(midX,z0,0,-1),x1-x0,.36,[[4.2,1.35,2.1],[.8,1.35,2.1]]],
    [b.facade(midX,z1),x1-x0,.36,[[-2,1.85,1.77],[1,1.85,1.77],[4,1.85,1.77]]],
    [b.facade(x0,midZ,-1,0),z1-z0,.55,[]]
  ];
  for(const [f,width,t,windows,door] of sides){
    const slots=[...windows];
    if(door)slots.push([0,2.4,1,1.85]);
    slots.sort((a,b)=>a[0]-b[0]);
    let start=-width/2;
    function wall(a,end,l,h){
      if(end-a<.01||h-l<.01)return;
      f.box((a+end)/2,(l+h)/2,-t/2,end-a,h-l,t,edge);
      for(let i=0;i<12;i++){
        const bottom=Math.max(.22+i*.261,l),top=Math.min(.22+(i+1)*.261,h);
        if(top-bottom<.01)continue;
        const dy=top-bottom,y=(bottom+top)/2;
        const light=(.925+b.r()*.15)*(y<.55||y>3?.75:1);
        f.panel((a+end)/2,y,.012,end-a,dy-.006,0xd5894b,b.wood(),light);
        f.panel((a+end)/2,y,-t-.012,end-a,dy-.006,0xffb86c,b.wood(),light);
      }
    }
    for(const [u,w,y,half=.68] of slots){
      wall(start,u-w/2,.22,3.35);
      wall(u-w/2,u+w/2,.22,y-half);
      wall(u-w/2,u+w/2,y+half,3.35);
      start=u+w/2;
    }
    wall(start,width/2,.22,3.35);
    for(const [u,w,y] of windows){
      for(const side of [-1,1]){
        f.box(u+w*.5*side,y,-t/2,.135,1.61,t+.22,cream);
        f.box(u,y+.73*side,-t/2,w+.36,.14,t+.27,cream,b.wood());
      }
      f.box(u,y,-.04,w,.068,.17,cream);
      f.box(u,y,-.04,.078,1.33,.16,cream);
    }
  }
  const low=b.count();
  cabinRoof(b,bounds,0xb3422b);
  const floor=b.facade(midX,midZ),entry=b.facade(x1,midZ,1,0),inside=b.facade(x1-.55,midZ,-1,0);
  for(let i=0;i<38;i++){
    const d=(i+.5)*.316-6;
    for(let j=0;j<3;j++)floor.top((j-1)*4.67,.249,d,4.661,.311,0xdb995d,b.wood(),.78+.27*b.r());
  }
  for(const [f,width,t,windows,door] of sides){
    f.box(0,3.25,-t-.051,width,.28,.25,oak,b.wood());
    for(const side of [-1,1]){
      f.box(side*(door?width/4+.6:width/4),.365,-t-.02,door?width/2-1.2:width/2,.23,.14,oak,b.wood());
      f.box(side*(width/2-.53),1.78,-t-.079,.21,3.12,.17,oak);
      f.box(side*(width/2-.06),1.75,0,.25,3.15,.25,oak);
    }
    for(const [u,w,y] of windows){
      f.box(u,y-.83,-t-.08,w+.52,.13,.32,oak,b.wood());
      f.box(u,y+.946,-t-.13,w+1.01,.058,.079,iron);
      for(const side of [-1,1]){
        f.box(u+side*(w/2+.49),y+.949,-t-.13,.12,.12,.12,brass);
        // Pinched checks, four real folds per panel.
        for(let k=0;k<4;k++){
          const part=(s,v)=>f.point(u+side*(w*.5+.014+(s/4-.36)*(.51-.27*(v===1))),y+.9-.856*v,-t-.164+(s%2)*.094);
          for(let l=0;l<2;l++)b.quad([part(k,l+1),part(k+1,l+1),part(k+1,l),part(k,l)],0xffffff,[cloth[0]+k*58,cloth[1]+l*108,58,108],k%2?1.22:.91);
        }
        f.box(u+side*(w*.5+.056),y+.044,-t-.146,.29,.095,.081,brass);
      }
    }
  }
  for(const side of [-1,1]){
    // New jambs are outside the original 2.4 m opening.
    inside.box(side*1.315,1.72,.045,.21,2.99,.19,oak);
    inside.box(side*1.23,1.64,.157,.056,2.85,.06,cream);
    entry.box(1.32*side,1.68,.204,.22,3.08,.18,oak);
    inside.box(side*1.796,2.69,.1,1.15,.15,.21,oak,b.wood(),side*.81);
    for(const h of [.52,2.79]){
      inside.box(side*1.315,h,.168,.21,.18,.067,iron);
      inside.box(side*1.315,h,.211,.055,.055,.03,brass,white,PI/4);
    }
    for(const f of [entry,inside]){
      // Sconces have bright glass, blackened steel caps and handles.
      const u=1.83*side,h=2.11,d=f===entry?.275:.1;
      f.box(u,h,d,.24,.48,.15,iron);
      f.box(u,h+.26,d+.116,.052,.059,.36,iron);
      f.box(u,h-.02,d+.24,.18,.29,.16,0xffc041,white,0,3.8);
      for(const s of [-1,1]){
        f.box(u+.092*s,h-.02,d+.312,.025,.29,.024,iron);
        f.box(u,h-.02+.174*s,d+.24,.29,.066,.25,iron);
      }
    }
  }
  inside.box(0,3.153,.1,3.31,.27,.27,edge,b.wood());
  cabinPorch(b,entry,x1,midZ);
  // Pine relief above the front canopy.
  for(const s of [-1,1])entry.box(s*.867,4.128,.649,1.59,.17,.171,cream,b.wood(),s*.672);
  entry.box(0,4.032,.702,.108,.814,.107,cream);
  for(let j=0;j<3;j++)for(const s of [-1,1]){
    entry.box(s*(.152-.033*j),3.986+.203*j,.729,.486-.104*j,.119,.093,cream,white,-s*.72);
  }
  // Slatted roof underlay on the inside, trusses and black iron straps.
  for(const side of [-1,1]){
    const pitch=side*Math.atan2(2.35,6.475);
    inside.box(side*3,4.48,6.3,6.34,.113,13.6,0xb26f3a,b.wood(),-pitch);
    for(let i=0;i<5;i++){
      const d=.21+i*2.98;
      inside.box(side*3,4.352,d,6.4,.21,.18,oak,b.wood(),-pitch);
      inside.box(side*4.2,3.82,d,2.36,.19,.17,oak,b.wood(),-side*.57);
    }
  }
  for(let i=0;i<5;i++){
    const d=.21+i*2.98;
    inside.box(0,3.352,d,11.69,.25,.21,oak,b.wood());
    inside.box(0,4.36,d,.21,2.034,.23,oak);
    for(const u of [0,-3.27,3.27])inside.box(u,3.352,d,.245,.285,.256,iron);
  }
  // Retain the original door's stop angle, adding timber battens and latch.
  const door=b.facade(x1+.68,midZ+1.15,0,-1);
  for(const s of [-1,1]){
    for(const h of [.42,2.48])door.box(0,h,s*.093,1.99,.18,.056,0xa93c22,b.wood());
    door.box(0,1.45,s*.096,2.57,.135,.06,0xaa402b,b.wood(),.8);
    door.box(-.836,1.41,s*.155,.123,.31,.15,iron);
    door.box(-.836,1.41,s*.249,.137,.117,.076,brass);
  }
  return low;
}

// Leave an uninterrupted floor between the door and every wall. The frames
// and clerestories are part of the shell. Sun can reach the floor through them.
function shellWall(b,id,nx,nz,face,eave,street,width){
  const [kind,,,paint,trim]=shops[id];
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
  function wall(a,d,y0,y1){
    if(d<=a||y1<=y0)return;
    const u=(a+d)*.5,span=d-a;
    face.box(u,(y0+y1)*.5,0,span,y1-y0,.30,edge);
    for(let i=0;i<17;i++){
      const bot=Math.max(.287+.254*i,y0),top=Math.min(.287+.254*(i+1),y1);
      if(top-bot<.008)continue;
      const h=(top+bot)*.5,wood=b.wood();
      const tone=(.94+b.r()*.13)*(h>eave-.42?.69:h<.53?.78:1);
      face.panel(u,h,.164,span,top-bot-.003,paint,wood,tone);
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
      face.box(u+s*(w*.5+.043),mid,0,.138,y1-y0+.24,.482,cream);
      face.box(u,(s<0?y0:y1)+s*.032,0,w+.323,.148,.517,cream,b.wood());
    }
    face.box(u,mid,.048,.078,y1-y0,.135,cream);
    face.box(u,street?mid+.28:mid,.048,w,.069,.117,cream);
    face.box(u,y0-.141,-.199,w+.308,.115,.226,oak,b.wood());
    if(!street){
      for(const side of [-1,1])face.panel(u+side*(w*.5+.324),mid,.216,.413,1.517,trim,planks);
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
    face.box(side*(width/2-.27),eave*.5+.11,-.204,.224,eave-.21,.24,oak);
  }
  face.box(0,eave-.171,.168,width+.139,.213,.186,cream,b.wood());
  face.box(0,eave-.262,-.196,width,.291,.216,oak,b.wood());
  if(street){
    for(const s of [-1,1])face.box(s*1.293,1.58,-.122,.176,2.55,.307,cream);
    face.box(0,2.928,-.126,2.765,.216,.296,oak,b.wood());
  }
}

function emptyRoom(b,front,span,depth,eave){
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
function garageCanopy(b,front,span,depth){
  const tin=0x5e726a,trim=0x3f504d,timber=0x947357,steel=0x424947;
  const post=span/2-.45,run=span/2+1.08,mid=-depth/2,cover=depth+2.24;
  const eave=7.27,rise=2.71,peak=eave+rise,slope=Math.atan2(rise,run);
  const length=hypot(run,rise),top=u=>peak-abs(u)*rise/run;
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
      front.box(u,.54,-v,.79,1.03,.79,steel);
      front.box(u,1.07,-v,.791,.15,.79,brass);
      front.box(u,5.98,-v,.657,.21,.657,trim);
      front.box(u,6.38,-v,.681,.59,.681,oak);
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
    front.box(0,6.554,-v,span+.056,.096,.451,edge);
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
  const low=b.count();
  for(const s of [-1,1]){
    for(let j=1;j<30;j++){
      front.box(s*run/2,eave+rise/2+.149,mid+(j/30-.5)*cover,length,.093,.068,tin,white,-s*slope,1.32);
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
function shopShell(b,id,bounds,front,nx,nz){
  const [x0,z0,x1,z1]=bounds,cx=(x0+x1)/2,cz=(z0+z1)/2;
  const [,,,,trim,tin,rise,eave]=shops[id];
  const w=x1-x0,d=z1-z0,span=nx?d:w,depth=nx?w:d;
  const width=w+1.03,run=d/2+.62;
  front.box(0,.16,-depth/2,span+.7,.32,depth+.7,edge);
  for(const [x,z,sx,sz,len] of [[cx,z0,0,-1,w],[cx,z1,0,1,w],[x0,cz,-1,0,d],[x1,cz,1,0,d]]){
    const f=b.facade(x,z,sx,sz),street=sx===nx&&sz===nz;
    shellWall(b,id,sx,sz,f,eave,street,len);
    if(!sx)continue;
    const gable=id===1?0x954f34:trim;
    b.quad([f.point(-run,eave-.07,.167),f.point(run,eave-.07,.167),f.point(.01,eave+rise,.167),f.point(-.01,eave+rise,.167)],gable);
    f.box(0,eave,.207,run*2,.215,.24,oak,b.wood());
    f.box(0,eave+rise*.48,.239,.19,rise,.192,oak);
    for(const side of [-1,1]){
      const pitch=-side*Math.atan2(rise,run);
      f.box(side*run*.5,eave+rise*.5,.495,hypot(run,rise)+.16,.302,.187,cream,b.wood(),pitch);
      f.box(side*run*.187,eave+rise*.3,.254,hypot(run*.375,rise*.6),.17,.173,oak,b.wood(),-pitch*1.43);
    }
  }
  const end=b.facade(cx,cz,1,0);
  for(const side of [-1,1]){
    const pitch=-side*Math.atan2(rise,run),len=hypot(run,rise);
    end.box(side*run*.5,eave+rise*.5,0,len+.18,.254,width,tin,white,pitch);
    end.box(side*run,eave-.081,0,.18,.269,width,edge);
  }
  end.box(0,eave+rise+.139,0,.344,.18,width+.267,iron);
  const awning=1.486;
  front.box(0,3.587,awning/2,span-.293,.183,awning,tin);
  for(const side of [-1,1]){
    const u=side*(span*.5-.345);
    front.box(u,1.83,.406,.242,3.416,.218,oak);
    front.box(u,.526,.406,.348,.672,.334,edge);
    front.box(u,3.042,.806,.159,.17,.932,oak);
    front.box(u,3.211,1.073,.192,.673,.196,oak);
  }
  front.box(0,3.452,awning,span-.293,.396,.156,trim,b.wood());
  front.box(0,3.683,awning,span-.234,.129,.165,trim);

  return {eave,run,rise,width,end};
}

// Rooflines refer to the trades below. Timber mill, pet lodge, tailor's false
// front and festival kiosk each have a separate silhouette.
function landmark(b,id,front,bounds){
  const [x0,z0,x1,z1]=bounds,cx=(x0+x1)/2,cz=(z0+z1)/2;
  const [,,,paint,trim,tin]=shops[id];
  function disc(u,y,d,w,h,col,steps=16){
    const p=(i)=>front.point(u+w*cos(PI*2*i/steps),y+h*sin(PI*2*i/steps),d);
    for(let j=0;j<steps;j+=2)b.quad([front.point(u,y,d),p(j),p(j+1),p(j+2)],col);
  }
  function brick(x,z,h){
    const stack=b.facade(x,z);
    stack.box(0,h-1.402,0,1.089,3.088,.912,0x9f5132);
    for(let j=0;j<7;j++)stack.box(0,h-.326*j,0,1.133,.059,.969,0xe59663);
    stack.box(0,h+.211,0,1.317,.29,1.101,edge);
    stack.box(0,h+.559,0,.811,.475,.654,iron);
    stack.box(0,h+.831,0,1,.132,.831,iron);
  }
  if(id===0){
    // Taller sawmill roof monitor, kiln stack and iron axe medallion.
    brick(cx-4.7,cz-.4,8.361);
    front.box(0,6.717,-4.745,6.32,1.826,2.58,oak,b.wood());
    front.box(0,7.671,-4.745,6.893,.263,3.241,trim);
    for(let k=-3;k<=3;k++){
      front.box(k*.821,6.997,-3.392,.792,.768,.144,cream);
      front.panel(k*.821,6.997,-3.306,.643,.591,iron);
    }
    front.box(0,4.281,.387,4.751,1.792,.247,edge,b.wood());
    for(const side of [-1,1]){
      front.box(side*2.143,4.228,.552,.161,1.974,.121,brass);
      front.box(side*.823,4.267,.631,2.138,.194,.16,cream,b.wood(),side*.77);
      front.box(side*1.536,4.497,.734,.674,.776,.172,iron,white,-side*.39);
      front.box(side*1.678,4.186,.788,.773,.155,.206,0xd1cdc3,white,-side*.39);
    }
  }else if(id===1){
    brick(cx+4.73,cz+1.472,7.875);
    // Forward-facing peaked dormer and a round, relief paw crest.
    front.box(0,4.437,-1.66,5.783,1.777,4.792,0x87654f,b.wood());
    b.quad([front.point(-2.891,5.228,.733),front.point(2.891,5.228,.733),
      front.point(.005,6.989,.733),front.point(-.005,6.989,.733)],0x9a805f);
    for(const side of [-1,1]){
      front.box(side*1.532,6.002,-1.732,3.812,.211,5.361,tin,white,-side*.542);
      front.box(side*1.532,6.002,.977,3.976,.248,.211,cream,b.wood(),-side*.542);
      front.box(side*2.682,4.45,.815,.306,1.72,.221,oak);
      front.box(side*2.231,4.415,.815,1.428,.162,.188,oak,b.wood(),-side*.746);
    }
    disc(0,5.047,.811,1.318,1.318,cream);
    disc(0,5.047,.838,1.197,1.197,trim);
    disc(0,4.826,.853,.576,.466,cream);
    for(const side of [-1,1]){
      disc(side*.649,5.255,.861,.193,.254,cream,10);
      disc(side*.235,5.573,.861,.196,.266,cream,10);
    }
  }else if(id===2){
    // Western-style stepped parapet with raised stitching and a jeans crest.
    for(let j=0;j<3;j++){
      const top=5.127+.699*j,w=12.36-j*2.881;
      front.box(0,(3.729+top)/2,.611-.089*j,w,top-3.729,.302,paint);
      front.box(0,top,.626-.089*j,w+.35,.221,.437,cream,b.wood());
      front.box(0,top-.144,.71-.089*j,w+.093,.072,.341,trim);
    }
    front.box(0,4.973,.891,5.754,2.566,.257,trim);
    for(const side of [-1,1]){
      front.box(side*2.712,4.984,1.036,.096,2.441,.101,brass);
      front.box(side*1.866,5.026,1.036,.841,.128,.089,cream);
      front.box(side*1.864,4.773,1.036,.467,.075,.087,cream);
      front.box(side*.39,4.898,1.135,.616,1.741,.232,0x4786a6,white,side*.125);
      front.box(side*.51,4.137,1.27,.661,.211,.143,0x96c6cb,white,side*.125);
      front.box(side*.361,5.342,1.291,.362,.367,.149,0x246784);
      front.box(side*.353,5.252,1.374,.327,.075,.076,brass);
    }
    front.box(0,5.694,1.121,1.378,.327,.322,0x80afbb);
    front.box(0,5.747,1.326,1.327,.127,.093,0xaa5f34);
    front.box(0,5.742,1.404,.246,.186,.074,brass);
  }else{
    // Single brass wheel on a timber board above the open door.
    front.box(0,4.64,.378,3.29,1.744,.226,trim,b.wood());
    disc(0,4.64,.52,.714,.714,brass,32);
    disc(0,4.64,.54,.638,.638,trim,32);
    for(let i=0;i<4;i++)front.box(0,4.64,.573,1.314,.058,.046,brass,white,i*PI/4);
    disc(0,4.64,.61,.157,.157,cream);
  }
}

function storefront(b,id,layout,names){
  const [kind,name,node,,trim,tin]=shops[id];
  names['Building_'+name].visible=false;
  if(names['Detail_'+name])names['Detail_'+name].visible=false;
  const bounds=layout.buildings_minxy_maxxy[kind];
  const [x0,z0,x1,z1]=bounds,cx=(x0+x1)/2,cz=(z0+z1)/2;
  const door=layout.nodes[node],w=x1-x0,d=z1-z0;
  const nx=door.x===x0?-1:0,nz=door.y===z0?-1:door.y===z1?1:0;
  const front=b.facade(door.x,door.y,nx,nz),span=nx?d:w;
  if(kind==='garage')return garageCanopy(b,front,span,w);
  const parts=shopShell(b,id,bounds,front,nx,nz);
  landmark(b,id,front,bounds);
  const low=b.count();
  const {eave,run,rise,width,end}=parts;
  for(const side of [-1,1]){
    const pitch=-side*Math.atan2(rise,run),len=hypot(run,rise);
    for(let j=.19;j<width;j+=.51)end.box(side*run*.5,eave+rise*.5+.151,j-width/2,
      len+.139,.079,.052,tin,white,pitch,1.41);
  }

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
    for(const side of [-1,1]){
      const shutter=u+side*1.08;
      front.box(shutter,2.05,.236,.395,1.482,.073,trim);
      front.panel(shutter,2.05,.286,.336,1.346,trim,planks);
      front.box(u+side*.415,.462,.731,.099,.343,.041,iron);
    }
    front.box(u,.631,.54,1.339,.077,.49,edge,b.wood());
    // Cedar box with individual sprigs tucked below the pane.
    front.box(u,.474,.475,1.354,.333,.405,oak,b.wood());
    for(let j=0;j<9;j++){
      const p=u+(j-4)*.131,ht=.155+b.r()*.174,lean=b.r()*.24-.12;
      front.panel(p,.658+ht*.5,.467,.082,ht,0x47653b);
      b.quad([front.point(p-.083,.673,.626),front.point(p+.056,.66,.594),
        front.point(p+lean+.053,.65+ht,.588),front.point(p+lean-.013,.69+ht,.602)],j%2?0x718941:0x246338);
      if(j%2)front.box(p+lean,.722+ht,.598,.139,.13,.121,0xd5c39e,white,b.r());
    }
  }
  for(const side of [-1,1]){
    front.box(1.32*side,1.632,.163,.232,2.67,.238,cream);
    front.box(1.25*side,1.563,.259,.087,2.53,.161,oak);
    front.box((span/2-.328)*side,3.191,.889,.225,.51,.225,oak);
    front.box((span/2-.328)*side,3.15,.684,.12,.104,1.261,oak);
    front.box(1.483*side,2.437,.217,.177,.36,.252,iron);
    front.box(1.483*side,2.449,.393,.188,.291,.171,0xffbd45,white,0,3.);
    front.box(1.483*side,2.621,.38,.318,.093,.289,iron);
  }
  front.box(0,2.88,.186,2.863,.175,.23,cream,b.wood());
  front.box(0,3.216,.1,2.443,.514,.135,trim,b.wood());

  return low;
}

// A tube swept through points on a bridge side. Share the rings at each
// turn so even an oblique walk along the railing never exposes a gap.
function cable(b,f,path,d,r,col,sides=6){
  let prev;
  for(let i=0;i<path.length;i++){
    const [x,y]=path[i],left=path[Math.max(0,i-1)],right=path[Math.min(path.length-1,i+1)];
    const angle=Math.atan2(right[1]-left[1],right[0]-left[0]);
    const ring=[];
    for(let j=0;j<sides;j++){
      const a=j*2*PI/sides,h=r*sin(a);
      ring.push(f.point(x-h*sin(angle),y+h*cos(angle),d+r*cos(a)));
    }
    if(prev)for(let j=0;j<sides;j++){
      const k=(j+1)%sides;
      b.quad([prev[j],ring[j],ring[k],prev[k]],col,white,j%2?.86:1);
    }
    prev=ring;
  }
}

function hangingWalk(b,f,detail,{post:half,end,length}){
  const flax=0xd29a59,hemp=0x946337;
  const bay=half/6;
  // The suspension line is high at the timber saddles, with twelve equal
  // hanger bays. The walking surface stays horizontal as in the simulation.
  const sag=u=>1.592+3.061*(u/half)**2;
  const main=[];
  for(let i=-12;i<=12;i++)main.push([i*bay/2,sag(i*bay/2)]);
  if(!detail){
    f.box(0,-.195,0,length,.327,.289,edge,b.wood());
    f.box(0,.139,0,length,.188,.246,oak,b.wood());
    cable(b,f,main,-.031,.099,hemp,8);
    for(const s of [-1,1]){
      const u=s*half;
      // The short backstay ends at its own iron shoe beside the walkway.
      cable(b,f,[[u,4.65],[(end-.044)*s,.359]],-.072,.086,hemp);
      f.box(s*(end-.13),.217,-.029,.287,.544,.341,iron);
      f.box(u,1.938,0,6.069,.479,.479,0xb36a36,b.wood(),PI/2);
      f.box(u,4.971,0,.603,.227,.592,edge,b.wood());
      f.box(u,5.126,0,.501,.108,.501,0xf3b05c);
      f.box(u,-.197,-.159,.689,1.013,.757,edge,b.wood());
      for(const y of [.315,1.297,4.404,4.772])f.box(u,y,0,.541,.155,.541,iron);
    }
    for(let j=-6;j<=6;j++){
      const u=j*bay;
      if(abs(j)<6){
        cable(b,f,[[u,.045],[u,sag(u)]],-.031,.039,flax);
        f.box(u,sag(u),-.031,.111,.247,.232,iron);
        if(j%2===0)f.box(u,.544,0,1.567,.197,.197,oak,b.wood(),PI/2);
      }
      if(j<6&&j%2===0)for(const h of [.646,1.208]){
        const line=[];
        for(let k=0;k<=4;k++)line.push([u+k*bay/2,h-.093*sin(k*PI/4)]);
        cable(b,f,line,.059,h>1?.057:.037,h>1?flax:hemp);
      }
    }
    return;
  }
  for(const s of [-1,1]){
    const u=s*half;
    // Iron collars, coiled rope and brass fasteners at both load points.
    for(const y of [.315,1.297,4.404,4.772])for(const side of [-1,1]){
      f.box(u,y,side*.285,.098,.098,.052,brass,white,PI/4);
    }
    for(const h of [.936,4.012])for(let j=0;j<4;j++){
      f.box(u,h+j*.076,0,.543+(j%2)*.019,.062,.544,j%2?flax:0xedba72);
    }
    for(const h of [1.048,4.126]){
      cable(b,f,[[u-.16,h+.11],[u-.064,h+.026],[u+.035,h-.026],[u+.13,h-.12]],.284,.039,hemp);
      cable(b,f,[[u-.112,h-.129],[u-.042,h-.018],[u+.04,h+.071],[u+.083,h+.142]],.327,.038,flax);
      f.box(u-.009,h+.011,.353,.117,.092,.057,hemp,white,.48);
    }
    // Compact lamps inset toward the posts, outside the whole walking lane.
    f.box(u,3.011,.247,.192,.102,.183,iron);
    f.box(u,2.799,.308,.266,.321,.155,0xffb744,white,0,3);
    for(const k of [-1,1]){
      f.box(u,2.799+k*.193,.298,.375,.077,.251,iron);
      f.box(u+k*.131,2.799,.387,.033,.34,.041,iron);
    }
    f.box(u,2.799,.395,.245,.035,.021,iron);
  }
  for(let j=-5;j<=5;j++){
    const u=j*bay,even=j%2===0;
    if(even){
      f.box(u,1.294,0,.247,.119,.247,edge);
      f.box(u,1.355,0,.189,.026,.186,brass);
      f.box(u,.29,0,.245,.155,.245,iron);
    }
    const y=even?1.162:1.069;
    f.box(u,y,.047,.161,.219,.198,hemp,white,.28);
    for(const side of [-1,1])f.box(u,y+side*.058,.052,.195,.051,.206,flax,white,-.173);
    f.box(u,sag(u),.096,.082,.082,.047,brass,white,.785);
  }
}

function freightTruss(b,f,detail,{post,length}){
  // South steel bridge: open trusses stay readable from the chase camera
  // without closing either of its broad vehicle lanes.
  const red=0xa35037,lit=0xd28757,dark=0x503934;
  // A through-span Warren truss on each edge, open above every cargo lane.
  const dx=post/3,bottom=.353,top=3.32;
  function beam(u,y,w,h,angle=0){
    f.box(u,y,0,w,h,.188,red,steelWeb,angle);
    for(const k of [-1,1]){
      const t=k*(h/2-.014);
      f.box(u-t*sin(angle),y+t*cos(angle),0,w,.058,.307,k<0?dark:lit,white,angle);
    }
  }
  if(!detail){
    f.box(0,-.174,0,length,.437,.36,dark);
    beam(0,bottom,length-.173,.297);
    beam(0,top,dx*4+.319,.348);
    f.box(0,1.019,.139,length-.437,.131,.108,red,steelWeb);
    f.box(0,1.103,.142,length-.424,.051,.146,cream);
    for(let j=-3;j<=3;j++){
      const u=j*dx,y=j%2?bottom:top;
      if(abs(j)<3)f.box(u,(top+bottom)/2,-.118,.148,top-bottom,.141,dark);
      if(j<3)beam(u+dx/2,(top+bottom)/2,hypot(dx,top-bottom)+.088,.312,Math.atan2(j%2?top-bottom:bottom-top,dx));
      f.box(u,y,0,.571,.519,.371,red);
    }
    for(const s of [-1,1]){
      const u=(post+.018)*s;
      f.box(u,.768,0,.568,1.593,.5,red,steelWeb);
      f.box(u,1.58,0,.642,.131,.571,iron);
      f.box(u,1.733,0,.313,.211,.283,0xffaf26,white,0,1.86);
      f.box(u,1.876,0,.359,.086,.344,iron);
      // Squared stone bearing blocks extend below the waterline.
      f.box(dx*2*s,-.866,-.027,1.112,1.298,.993,0x755845);
      f.box(dx*2*s,-.431,-.027,1.301,.283,1.174,0xb78b63);
      f.box(dx*2*s,-.253,-.027,1.021,.111,.903,iron);
    }
    return;
  }
  for(let j=-3;j<=3;j++){
    const u=j*dx,y=j%2?bottom:top;
    for(const side of [-1,1]){
      f.box(u,y,side*.189,.469,.416,.044,0x864531,steelWeb);
      for(const a of [-1,1])for(const v of [-1,1]){
        f.box(u+a*.146,y+v*.113,side*.222,.078,.078,.044,0xe8b878,white,PI/4);
      }
    }
    if(abs(j)<3){
      f.box(u,1.007,.079,.216,.245,.29,dark);
      f.box(u,1.066,.238,.115,.087,.062,brass);
    }
  }
  for(const s of [-1,1]){
    // Slashes are clipped to the yellow plate, facing traffic at either end.
    const u=(post+.018)*s;
    f.box(u+s*.304,.921,0,.087,1.181,.568,iron);
    f.box(u+s*.361,.921,0,.051,1.089,.486,0xffc73a,white,0,1.31);
    for(let i=0;i<3;i++){
      const y=.398+i*.317,x=u+s*.394;
      b.quad([f.point(x,y,-.239),f.point(x,y+.262,.239),f.point(x,y+.412,.239),f.point(x,y+.15,-.239)],0x342421);
    }
    f.box(u,.967,.286,.472,.831,.065,dark);
    for(let j=0;j<3;j++)f.box(u,.689+j*.264,.328,.422,.103,.026,0xffc732,white,s*.42);
  }
}

function stoneBridge(b,f,detail,{post,length}){
  const stone=0x938d81,cap=0xbfb69f;
  const bays=6,step=(post*2)/bays;
  if(detail){
    for(let u=-post+.9;u<post;u+=1.8)f.box(u,1.08,0,.91,.14,.34,cap,flagstones[1]);
    return;
  }
  for(let i=0;i<=bays;i++){
    const u=-post+i*step;
    f.box(u,.36,0,.62,.54,.62,stone,flagstones[i%4]);
    f.box(u,.7,0,.79,.18,.77,cap,flagstones[2]);
  }
  // Break up the long parapet at the same scale as the paving.
  const span=(length-.65)/(2*bays);
  for(let i=0;i<2*bays;i++)f.box((i-bays+.5)*span,.91,0,span,.26,.30,stone,flagstones[i%4]);
}

function pavedDeck(b,deck,{width,length,end},stone){
  // A continuous bed under flush faces keeps the joints opaque from below.
  deck.box(0,-.065,0,width,.36,length,stone?0x75695a:0x38484d);
  const rows=Math.round(length/(stone?.88:1.38)),depth=length/rows;
  const cols=Math.round(width/(stone?1.75:2)),span=width/cols;
  const limestone=[0xb3ae9f,0xbcb6a3,0xa4a79e,0xb5aa97,0xb3b3a9];
  for(let j=0;j<rows;j++){
    const d=(j+.5)*depth-end;
    const shift=stone && j%2 ? .5 : 0;
    for(let i=0;i<cols+shift;i++){
      const left=Math.max(0,i-shift)*span,right=Math.min(cols,i+1-shift)*span;
      const u=(left+right-width)/2;
      const color=stone?limestone[Math.floor(b.r()*limestone.length)]:0x7b909c;
      const face=stone?flagstones[Math.floor(b.r()*flagstones.length)]:tread;
      deck.top(u,.125,d,right-left,depth,color,face,.94+.12*b.r());
    }
    if(!stone)for(const side of [-1,1]){
      deck.top(side*(width/2-.38),.13,d,.105,depth-.23,0xf2bc62,steelWeb,.84+.15*b.r());
    }
  }
}

function timberBridge(b,f,detail,{post,length}){
  const oak=0x80502f,dark=0x40281d,iron=0x394448;
  // Cross beams deliberately repeat at the same rhythm as surface()'s
  // raised planks. Two shallow wheel ruts are visually apparent.
  for(let u=-post+.45;u<post;u+=1.65){
    f.box(u,.25,0,.22,.43,.46,dark);
    f.box(u,.47,0,.36,.10,.62,oak);
    if(detail){
      f.box(u,.72,0,.12,.48,.13,oak);
      f.box(u,.97,0,.42,.08,.16,iron);
    }
  }
  for(const side of [-1,1]){
    f.box(0,.57,side*.08,length-.42,.15,.18,oak);
    if(detail)for(let u=-post+1;u<post;u+=3.3)f.box(u,.94,side*.1,.13,.62,.14,oak);
  }
}

function crossing(b,names,plan,style,hide){
  // New valley exports use the crossing key. Their plain slabs sit above
  // the finished surfaces, hiding the paving and duplicating the rails.
  for(const name of hide)if(names[name])names[name].visible=false;
  const {x,y,width,length,end,post,rail}=plan;
  const timber=style==='timber',stone=style==='stone';
  const deck=b.facade(x,y,1,0);
  const build=stone?stoneBridge:timber?timberBridge:freightTruss;
  const sides=[-1,1].map(s=>b.facade(x,y+s*rail,0,-s));
  const count=Math.ceil(length/.5),step=length/count;
  const pieces=Math.ceil(width/4.75),span=width/pieces;
  if(!timber)pavedDeck(b,deck,plan,stone);
  else for(let i=0;i<pieces;i++){
    const u=(i-(pieces-1)/2)*span;
    for(let j=0;j<count;j++){
      const d=(j+.5)*step-end,wave=.10*Math.cos((d-x)*Math.PI/1.65);
      deck.box(u,.002+wave,d,span-.006,.246,step-.034,0xb77a47,b.wood(),0,.799+b.r()*.302);
    }
    if(i)deck.box(u-span/2,-.245,0,.33,.32,length,edge);
  }
  for(const s of [-1,1]){
    deck.box(s*(width/2+.255),-.04,0,.61,.314,length,stone?0x736659:timber?edge:0x394950);
    deck.box(s*(width/2+.068),.181,0,.139,.115,length,stone?0xb5a788:timber?oak:0x94a5a5);
  }
  for(let j=-3;j<=3;j++)deck.box(0,-.347,j*post/3,2*rail+.602,.205,.266,timber?oak:stone?0x736659:iron,timber?b.wood():white);
  for(const f of sides)build(b,f,false,plan);
  const low=b.count();
  for(const f of sides)build(b,f,true,plan);
  if(timber)for(let j=0;j<count;j++){
    const d=(j+.5)*step-end;
    for(const s of [-1,1]){
      const u=s*(width/2-.298);
      deck.top(u,.128,d,.086,.083,iron);
      deck.top(u,.131,d,.044,.037,brass);
    }
    for(let i=1;i<pieces;i++)for(const s of [-1,1]){
      deck.top(i*span-width/2+s*.103,.128,d,.061,.065,iron);
    }
  }
  if(timber)for(const side of [-1,1]){
    // Two pale, worn lanes make the low-jolt wheel ruts legible before a
    // driver commits to the shortcut. They sit on the timber rather than
    // changing steering or vehicle speed.
    deck.top(side*2.45,.142,0,.72,length-.46,0xd6a568,b.wood(),1.12);
    deck.top(side*2.45,.149,0,.15,length-.52,0xf4cd86,b.wood(),1.2);
  }
  if(style==='steel'){
    // A small hollow warning board and brass bell distinguish the southern
    // bridge; pursuit reads the sound elsewhere, this is its physical cue.
    // Keep both objects on one shoulder at the eastern mouth, entirely out
    // of the 16 m driving deck.
    const f=b.facade(x+end-.72,y+width/2+.65,1,0);
    f.box(0,1.08,0,.18,.71,.16,0x394348);
    f.box(0,1.42,.1,.52,.34,.11,0xe4b84c);
    f.box(0,1.71,.11,.26,.22,.14,0xffd56b);
    f.box(0,1.54,.21,.08,.10,.06,0x513c25);
  }
  return low;
}

// The lanterns and doorway are fixed. Approximate their diffuse bounce on
// cabin surfaces without adding point lights to the forest or a second pass.
function cabinLight(base,layout){
  const mat=base.clone();
  const entry=layout.nodes.H;
  mat.customProgramCacheKey=()=> 'cabin-bounce';
  mat.onBeforeCompile=shader=>{
    const coords='varying vec3 cabin;\n';
    shader.uniforms.door={value:new T.Vector3(entry.x-96,0,entry.y-64)};
    shader.vertexShader=coords+'uniform vec3 door;\n'+shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\ncabin=position-door;');
    shader.fragmentShader=coords+shader.fragmentShader.replace('#include <opaque_fragment>',`
      vec3 p=vec3(-cabin.x,cabin.y,abs(cabin.z));
      float room=smoothstep(.0,.42,p.x)*(1.-smoothstep(13.43,14.,p.x))
                 *(1.-smoothstep(5.62,6.,p.z))*(1.-smoothstep(3.15,4.72,p.y));
      float nearFloor=1.-smoothstep(.27,.88,p.y);
      float nearTrim=1.-smoothstep(.09,.6,min(abs(p.z-5.64),abs(abs(p.x-7.)-6.45)));
      vec3 lamp=p-vec3(.96,2.11,1.83);
      float flame=1./(1.+6.*dot(lamp,lamp));
      vec2 opening=vec2(abs(cabin.z+.26*p.x),p.y+.64*p.x);
      float skylight=(1.-smoothstep(.98,1.88,opening.x))*(1.-smoothstep(1.96,3.22,opening.y));
      float spill=(1.-smoothstep(.34,1.21,abs(opening.x-3.25)))*(1.-smoothstep(.49,1.01,abs(opening.y-1.72)));
      vec3 shade=vec3(.68,.62,.62)*(1.-.56*nearTrim*nearFloor);
      vec3 bounce=(skylight+spill)*vec3(1.85,1.42,.83)+flame*vec3(2.87,1.41,.54);
      outgoingLight*=mix(vec3(1.),shade+bounce,room);
      outgoingLight+=room*flame*flame*vec3(.18,.064,.013);
      #include <opaque_fragment>`);
  };
  return mat;
}

// The loading scale is a flush inlay above the GLB's original 36-sided disk.
// The painted log stack and four inbound arrows remain below the target ring.
function unloading(b,layout,names){
  // The extended-map GLB already has the market scale lifted to its terrain
  // elevation. Rebuilding it locally avoids applying that height twice.
  if(!layout.edges?.FT)b.include(names.Market_Scale);
  const low=b.count(),{x,y}=layout.nodes.T;
  const f=b.facade(x,y,-1,0);
  function ring(u,d,h,inner,outer,color,steps=36){
    const p=(i,r)=>f.point(u+cos(i*2*PI/steps)*r,h,d+sin(i*2*PI/steps)*r);
    for(let i=0;i<steps;i++)b.quad([p(i,outer),p(i,inner),p(i+1,inner),p(i+1,outer)],color);
  }
  const chord=t=>Math.sqrt(Math.max(0,7.53**2-t*t));
  for(let i=0;i<40;i++){
    const z=(i-20)*.375;
    const h=z+.369,a=chord(z),c=chord(h),n=Math.ceil((a+c)/4.3);
    for(let j=0;j<n;j++){
      const u=2*j/n-1,v=2*(j+1)/n-1;
      const light=(.83+.21*b.r())*(1-.32*(z/7.5)**4);
      b.quad([f.point(c*u,.1,h),f.point(c*v-.013,.1,h),f.point(a*v-.013,.1,z),f.point(a*u,.1,z)],
        0xdba269,b.wood(),light);
    }
  }
  ring(0,0,.102,7.412,7.833,iron);
  ring(0,0,.105,7.289,7.427,brass);
  ring(0,0,.106,7.766,7.85,0xb68452);
  for(let j=0;j<36;j++){
    const a=(j+.5)*PI/18;
    f.top(7.6*cos(a),.112,7.6*sin(a),.09,.09,0xd5b281);
  }
  const ink=0x823a21;
  ring(0,0,.105,2.368,2.618,ink);
  ring(0,0,.108,2.4,2.56,cream);
  for(const [u,d] of [[-.78,.633],[.78,.633],[0,-.718]]){
    ring(u,d,.104,.01,.75,ink,16);
    ring(u,d,.108,.01,.6,cream,16);
    ring(u,d,.111,.24,.342,ink,16);
  }
  for(const [nx,nz] of [[1,0],[0,1],[-1,0],[0,-1]]){
    const side=b.facade(x,y,nx,nz);
    for(const d of [3.878,4.586])for(const sign of [-1,1]){
      b.quad([side.point(0,.117,d),side.point(sign*.88,.117,d+.462),
        side.point(sign*.88,.117,d+.816),side.point(0,.117,d+.354)],cream);
    }
  }
  return low;
}

export function dressBuildings(scene,layout,names){
  const material=new T.MeshLambertMaterial({map:woodAtlas(),vertexColors:true,side:T.DoubleSide});
  // The closed deck casts from its underside. Avoid fine shadow stripes on
  // the upward-facing paving, especially with the smaller mobile shadow map.
  const paving=material.clone();
  paving.shadowSide=T.BackSide;
  const updates=[];
  const foundation=(node)=>{
    const p=layout.nodes[node];
    // The cabin and bridge meshes are already world-height geometry. Mountain
    // buildings are local shells, so use the raw pad height rather than the
    // walkable room surface, which includes its .328 m indoor floor.
    return !p||node==='H'||node==='U'||node==='M'||node==='S'?0:elevation(p.x,p.y);
  };
  function group(name,build,node){
    const surface=node==='U'||node==='S'?paving:material;
    const b=batch(scene,name==='Cabin'?cabinLight(material,layout):surface,name,232+updates.length);
    updates.push(b.finish(build(b),foundation(node)));
  }
  group('Cabin',b=>cabinDress(b,layout,names),'H');
  shops.forEach((row,i)=>group(row[1],b=>storefront(b,i,layout,names),row[2]));
  group('NorthStone',b=>crossing(b,names,bridgePlan(layout,'U'),'stone',['Bridge_NorthStone','Bridge_Freight']),'U');
  group('Scale',b=>unloading(b,layout,names),'T');
  group('MiddleTimber',b=>crossing(b,names,bridgePlan(layout,'M'),'timber',['Bridge_Foot']),'M');
  group('SouthSteel',b=>crossing(b,names,bridgePlan(layout,'S'),'steel',['Bridge_SouthSteel','Bridge_Steel']),'S');
  return camera=>{for(const update of updates)update(camera);};
}
