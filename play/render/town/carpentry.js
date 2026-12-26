import {effects} from '../../gpu/effects.js';
import {eastWindows,northWindows,southWindows,cabinDoor,windowHalfHeight,cabinRoof as roofLayout} from '../../../packages/gameplay/cabin-layout.ts';
import * as T from '../../vendor/three.module.min.js';
import {bridgePlan,shopWindows} from '../../../packages/world/town-collision.js';
import {elevation} from '../../../packages/gameplay/mountain.ts';
import {shopEaves} from '../../../packages/gameplay/travel.ts';
import {shopTiles,roofSkin,relief,sheet,shutter,flowerBox} from './shop-surfaces.js';

// Map metres, with each facade drawn in its own right / up / outward frame.
// All siding, wood grain, shutters and window trim share one local atlas.
const cream=0xffe5ad, iron=0x433831, oak=0x86502e, edge=0x623824, brass=0xeead54;
// Layout key, GLB shell, door, siding, trim, roof, rise and eave.
const shops=[
  ['tools','ToolShop','L',0xd49656,0x8a4127,0x9a4630,2.76,shopEaves.tools],
  ['pets','PetShop','Y',0xe9b778,0x347567,0x3e7867,3.19,shopEaves.pets],
  ['denim','DenimShop','I',0x8da8c0,0x264967,0x34516a,1.83,shopEaves.denim],
  ['garage','Garage','V'],
  ['prize','PrizeShop','Z',0xe2ae71,0x932f31,0x96352f,2.58,shopEaves.prize]
];
const white=[956,980,1,1], concrete=[535,531,195,196], cloth=[754,522,248,219];
const planks=[774,771,44,234];
// Lower left of the existing atlas. Leave a gutter around each mipmapped face.
const flagstones=[[8,520,240,112],[264,520,240,112],[8,648,240,112],[264,648,240,112]];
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
  shopTiles(c,random(253));
  const texture=new T.CanvasTexture(canvas);
  texture.colorSpace=T.SRGBColorSpace;texture.anisotropy=4;
  return texture;
}

// Keep the original indexed geometry for landmarks. Bake
// embellishments into the same buffer once; distance changes only drawRange.
function batch(scene,material,name,seed){
  const shop=shops.some(row=>row[1]===name);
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
  function quad(points,tint,patch=white,light=1,vertical=false){
    const [x,y,w,h]=patch,offset=position.length/3;
    c.set(tint).multiplyScalar(light);
    for(let j=0;j<4;j++){
      position.push(...points[j]);color.push(c.r,c.g,c.b);
      const k=vertical?(j+3)%4:j;
      uv.push((x+(k===1||k===2?w:0))/1024,1-(y+(k<2?h:0))/1024);
    }
    index.push(offset,offset+1,offset+2,offset,offset+2,offset+3);
  }
  function facade(x,z,nx=0,nz=1){
    // The pet lodge faces away from the sun. Bake a little reflected light
    // from the bright road into the north-facing porch without a new light.
    const fill=name==='PetShop'&&nz===-1?1.54:1;
    const point=(u,h,d)=>[x-96+nz*u+nx*d,h,z-64-nx*u+nz*d];
    function panel(u,h,d,w,height,col,tex=white,light=1){
      const a=u-w/2,b=u+w/2,l=h-height/2,t=h+height/2;
      quad([point(a,l,d),point(b,l,d),point(b,t,d),point(a,t,d)],col,tex,light*fill);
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
      // Run the grain along the length of posts, truss ties and lintels,
      // including the faces that point down the side of the building.
      const grain=shop&&tex[1]<512;
      quad(f,col,tex,light*fill,grain&&height>w);
      quad([back[1],back[0],back[3],back[2]],col,tex,light,grain&&height>w);
      for(let j=0;j<4;j++){
        const next=(j+1)%4;
        quad([back[j],back[next],f[next],f[j]],col,j%2&&!grain?white:tex,light*(j%2?.78:.9),
          grain&&depth>(j%2?height:w));
      }
    }
    return {panel,top,box,point,fill};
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
      const count=d>54?farCount:g.index.count;
      mesh.visible=d<158&&count>0;
      g.setDrawRange(0,count);
    };
  }
  return {include,facade,quad,finish,r,wood,count:()=>index.length};
}

// Same roof spans, ridge positions and pitch as the valley mesh. Exposed
// framing below the roof also hides the paper-thin profile at eye level.
function cabinRoof(b,bounds,color){
  const {x,y:z,w,d,eave,ridge}=roofLayout(bounds);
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
    [b.facade(x1,midZ,1,0),z1-z0,.55,eastWindows,true],
    [b.facade(midX,z0,0,-1),x1-x0,.36,northWindows],
    [b.facade(midX,z1),x1-x0,.36,southWindows],
    [b.facade(x0,midZ,-1,0),z1-z0,.55,[]]
  ];
  for(const [f,width,t,windows,door] of sides){
    const slots=[...windows];
    if(door)slots.push(cabinDoor);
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
    for(const [u,w,y,half=windowHalfHeight] of slots){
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
  const tin=0x4a827e,trim=0x345454,timber=0xc68d53,steel=0x424947;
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
    const boards=Math.ceil(run/.358);
    for(let i=-boards;i<boards;i++){
      const a=i*run/boards,d=(i+1)*run/boards-.009;
      const at=u=>eave+.01+rise*(1-abs(u)/run);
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

// Rooflines refer to the trades below. Timber mill, pet lodge, tailor's false
// front and festival kiosk each have a separate silhouette.
function landmark(b,id,front,bounds){
  const [x0,z0,x1,z1]=bounds,cx=(x0+x1)/2,cz=(z0+z1)/2;
  const [,,,paint,trim,tin]=shops[id];
  const disc=(...args)=>relief(b,front,...args);
  function brick(x,z,h){
    const stack=b.facade(x,z);
    stack.box(0,h-1.402,0,1.089,3.088,.912,0xe1a074);
    for(let j=0;j<9;j++){
      const shift=j%2?.149:-.149;
      for(const s of [-1,1]){
        const w=.553+s*shift;
        stack.box(s*(.553-w*.5),h-.326*j,0,w-.013,.301,.949,j%3?0xb25a36:0x9c4729,concrete);
      }
      for(const side of [-1,1])stack.box(.557*side,h-.326*j,shift,.021,.302,.023,0xdd9869);
    }
    stack.box(0,h+.211,0,1.317,.29,1.101,edge);
    stack.box(0,h+.559,0,.811,.475,.654,iron);
    stack.box(0,h+.831,0,1,.132,.831,iron);
  }
  if(id===0){
    // Taller sawmill roof monitor, kiln stack and iron axe medallion.
    brick(cx-4.7,cz-.4,8.361);
    front.box(0,6.717,-4.745,6.32,1.826,2.58,oak,b.wood());
    front.box(0,7.671,-4.745,6.893,.263,3.241,trim,sheet);
    front.box(0,7.499,-4.745,6.618,.105,3.018,cream,b.wood());
    for(let k=-5;k<=5;k++)front.box(.596*k,7.831,-4.745,.054,.067,3.22,tin);
    for(let k=-3;k<=3;k++){
      front.box(k*.821,6.997,-3.392,.792,.768,.144,cream);
      front.panel(k*.821,6.997,-3.306,.643,.591,iron);
    }
    for(let i=0;i<5;i++)front.box(0,4.001+.285*i,.389,4.163,.284,.257,edge,b.wood(),0,1+b.r()*.23);
    for(const side of [-1,1]){
      front.box(side*1.958,4.581,.535,.131,1.436,.107,brass);
      // Handles cross at different depths; a flared blade, sloped cheeks
      // and a bright steel edge make the axe readable over the shop name.
      const d=side<0?.64:.77;
      front.box(0,4.461,d,2.743,.141,.108,0xf8c67e,b.wood(),side*.59);
      front.box(side*1.022,5.147,d,.429,.398,.207,0x55504d,white,side*.59);
      const p=(u,v,z)=>front.point(side*(1.022+.831*u+.557*v),5.147+.557*u-.831*v,d+z);
      for(const [v,V,w,W,col] of [[.112,.518,.173,.413,0x6c6a60],[.518,.677,.413,.461,0xffefca]]){
        b.quad([p(-w,v,.106),p(w,v,.106),p(W,V,.072),p(-W,V,.072)],col);
        for(const t of [-1,1])b.quad([p(t*w,v,.106),p(t*W,V,.072),p(t*W,V,-.085),p(t*w,v,-.085)],col,white,.67);
        b.quad([p(-W,V,.072),p(W,V,.072),p(W,V,-.085),p(-W,V,-.085)],col,white,.69);
      }
      disc(side*1.022,5.147,d+.103,.071,.071,.044,brass,8);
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
      front.box(side*2.682,4.45,.815,.306,1.72,.221,oak,b.wood());
      front.box(side*2.231,4.415,.815,1.428,.162,.188,oak,b.wood(),-side*.746);
    }
    roofSkin(b,front,3.163,5.078,1.897,5.361,tin,true,-1.732);
    front.box(0,7.142,-1.652,.219,.171,5.531,trim,b.wood());
    disc(0,5.154,.721,1.31,1.31,.196,0xc17837,28);
    disc(0,5.154,.914,1.245,1.245,.073,cream,28);
    disc(0,5.154,.984,1.138,1.138,.096,trim,28);
    disc(0,4.886,1.077,.56,.397,.139,0xffda9f);
    for(const side of [-1,1]){
      disc(side*.585,5.322,1.077,.181,.237,.129,cream,12);
      disc(side*.202,5.642,1.077,.176,.264,.134,cream,12);
      disc(side*1.196,5.154,.987,.046,.046,.033,brass,8);
    }
  }else if(id===2){
    // Western-style stepped parapet with raised stitching and a jeans crest.
    for(let j=0;j<3;j++){
      const top=5.127+.699*j,w=12.36-j*2.881;
      const bottom=j?5.127+.699*(j-1):3.729;
      const strips=j?2:4;
      const strip=(top-bottom)/strips;
      for(let i=0;i<strips;i++)for(const side of [-1,1]){
        front.box(side*w/4,bottom+(i+.5)*strip,.611-.089*j,w/2,strip-.01,.302,paint,b.wood(),0,.9+.23*b.r());
      }
      front.box(0,top,.626-.089*j,w+.35,.221,.437,cream,b.wood());
      front.box(0,top-.144,.71-.089*j,w+.093,.072,.341,trim);
    }
    for(let j=0;j<7;j++)front.box(0,3.898+j*.366,.891,5.754,.362,.257,trim,b.wood());
    for(const side of [-1,1]){
      front.box(side*2.712,4.984,1.036,.096,2.441,.101,brass);
      front.box(side*1.866,5.026,1.036,.841,.128,.089,cream);
      front.box(side*1.864,4.773,1.036,.467,.075,.087,cream);
      front.box(side*.39,4.978,1.135,.616,1.63,.232,0x448ab4,concrete,side*.125);
      front.box(side*.484,4.233,1.27,.656,.211,.143,0xbacfcf,concrete,side*.125);
      for(let j=0;j<8;j++)front.panel(side*(.702-j*.021),4.42+j*.157,1.257,.025,.087,0xffd598);
      for(let j=0;j<9;j++)front.panel(side*(.845+j*.186),5.957,1.025,.114,.038,brass);
      front.box(side*.361,5.342,1.291,.362,.367,.149,0x246784);
      front.box(side*.353,5.252,1.374,.327,.075,.076,brass);
    }
    front.box(0,5.694,1.121,1.378,.327,.322,0x80afbb);
    front.box(0,5.747,1.326,1.327,.127,.093,0xaa5f34);
    front.box(0,5.742,1.404,.246,.186,.074,brass);
  }else{
    // An enamel wheel with alternating lacquer insets and a turned hub.
    for(let j=0;j<5;j++)front.box(0,4.01+j*.316,.417,3.734,.313,.208,trim,b.wood());
    disc(0,4.877,.511,.977,.977,.139,0x803f28,32);
    disc(0,4.877,.648,.931,.931,.071,brass,32);
    disc(0,4.877,.718,.819,.819,.041,edge,32);
    for(let j=0;j<12;j++){
      const a=j*PI/6;
      const at=(r,t)=>front.point(r*cos(a+t),4.877+r*sin(a+t),.764);
      b.quad([at(.146,-.231),at(.745,-.231),at(.745,.231),at(.146,.231)],[0xe34b27,0xffd382,0x2a7368][j%3]);
      disc(.866*cos(a),4.877+.866*sin(a),.713,.041,.041,.033,cream,8);
    }
    disc(0,4.877,.76,.222,.222,.087,brass);
    disc(0,4.877,.842,.129,.129,.071,cream,10);
    for(const s of [-1,1]){
      front.box(s*1.436,4.68,.542,.353,.353,.071,brass,white,PI/4);
      front.box(s*1.436,4.68,.589,.169,.169,.046,cream,white,PI/4);
    }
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
  roofSkin(b,end,run,eave,rise,width,tin,id===1||id===4);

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
    flowerBox(b,front,u,trim,[0xe35e24,0xff7161,0xb2a1ff,0,0xef3234][id]);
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

function pavedDeck(b,deck,{width,length,end}){
  // A continuous bed under flush faces keeps the joints opaque from below.
  deck.box(0,-.065,0,width,.36,length,0x75695a);
  const rows=Math.round(length/.88),depth=length/rows;
  const cols=Math.round(width/1.75),span=width/cols;
  const limestone=[0xb3ae9f,0xbcb6a3,0xa4a79e,0xb5aa97,0xb3b3a9];
  for(let j=0;j<rows;j++){
    const d=(j+.5)*depth-end;
    const shift=j%2 ? .5 : 0;
    for(let i=0;i<cols+shift;i++){
      const left=Math.max(0,i-shift)*span,right=Math.min(cols,i+1-shift)*span;
      const u=(left+right-width)/2;
      const color=limestone[Math.floor(b.r()*limestone.length)];
      const face=flagstones[Math.floor(b.r()*flagstones.length)];
      deck.top(u,.125,d,right-left,depth,color,face,.94+.12*b.r());
    }
  }
}

function crossing(b,names,plan){
  for(const name of ['Bridge_NorthStone','Bridge_Freight'])if(names[name])names[name].visible=false;
  const {x,y,width,length,post,rail}=plan;
  const deck=b.facade(x,y,1,0);
  const sides=[-1,1].map(s=>b.facade(x,y+s*rail,0,-s));
  pavedDeck(b,deck,plan);
  for(const s of [-1,1]){
    deck.box(s*(width/2+.255),-.04,0,.61,.314,length,0x736659);
    deck.box(s*(width/2+.068),.181,0,.139,.115,length,0xb5a788);
  }
  for(let j=-3;j<=3;j++)deck.box(0,-.347,j*post/3,2*rail+.602,.205,.266,0x736659,white);
  for(const f of sides)stoneBridge(b,f,false,plan);
  const low=b.count();
  for(const f of sides)stoneBridge(b,f,true,plan);
  return low;
}

// The lanterns and doorway are fixed. Approximate their diffuse bounce on
// cabin surfaces without adding point lights to the forest or a second pass.
function cabinLight(base,layout){
  const mat=base.clone();
  const entry=layout.nodes.H;
  if(effects)return effects.cabin(mat,entry);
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
      float grey=dot(outgoingLight,vec3(.2126,.7152,.0722));
      outgoingLight=mix(outgoingLight,vec3(grey),.22*room);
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
    return !p||node==='H'||node==='U'?0:elevation(p.x,p.y);
  };
  function group(name,build,node){
    const surface=node==='U'?paving:material;
    const b=batch(scene,name==='Cabin'?cabinLight(material,layout):surface,name,232+updates.length);
    updates.push(b.finish(build(b),foundation(node)));
  }
  group('Cabin',b=>cabinDress(b,layout,names),'H');
  shops.forEach((row,i)=>group(row[1],b=>storefront(b,i,layout,names),row[2]));
  group('NorthStone',b=>crossing(b,names,bridgePlan(layout,'U')),'U');
  group('Scale',b=>unloading(b,layout,names),'T');
  // The middle ford is an event tree and the southern crossing has been
  // removed from the route. Hide any legacy export meshes at both sites.
  for(const name of ['Bridge_Foot','Bridge_MiddleTimber','Bridge_SouthSteel','Bridge_Steel'])
    if(names[name])names[name].visible=false;
  return camera=>{for(const update of updates)update(camera);};
}
