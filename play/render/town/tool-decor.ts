import type {ShopRoom} from './shop-kit.ts';
import * as T from '../../vendor/three.module.min.js';
import {tool} from '../equipment/tools.ts';
import {catalog} from '../../../packages/gameplay/harvest.ts';
import {toolBays} from '../../../packages/gameplay/market.ts';
import {batchRigid} from '../batch.ts';

const walnut=0x533626,oak=0x926142,top=0xb68857,iron=0x3a3935;
const board=0x605d55,brass=0xc79b5e,cream=0xf2d7a0;

// Mill the shop furniture from a single repeating sheet. Bake the grain
// coordinates once, in metres, after merging the wooden parts of each room.
let timberGrain:T.CanvasTexture|undefined;
function woodMap(){
  const canvas=document.createElement('canvas');
  canvas.width=512;canvas.height=256;
  const c=canvas.getContext('2d')!;
  c.fillStyle='#fff6ea';c.fillRect(0,0,512,256);
  for(let j=-8;j<270;j+=1.17){
    c.beginPath();
    for(let x=0;x<=512;x+=4){
      const a=x*Math.PI/256;
      const wave=1.6*Math.sin(a+j*.03)+.67*Math.sin(5*a+.32*j)+.41*Math.cos(a*13+j*4);
      const knot=(j-95)*Math.exp(-((x-167)**2/4630+(j-95)**2/710));
      c.lineTo(x,j+wave-.83*knot);
    }
    c.lineWidth=.9+.37*Math.sin(j*78);
    c.strokeStyle='rgba(101,63,35,'+(.139+.09*Math.sin(j*461))+')';c.stroke();
  }
  const map=new T.CanvasTexture(canvas);map.colorSpace=T.SRGBColorSpace;
  map.wrapS=map.wrapT=T.RepeatWrapping;map.anisotropy=4;
  return map;
}

export function woodwork(r:ShopRoom,colors:number[]){
  if(typeof document==='undefined')return;
  const parts=r.g.children.filter((part):part is T.Mesh<T.BufferGeometry,T.MeshLambertMaterial>=>
    part instanceof T.Mesh&&part.material instanceof T.MeshLambertMaterial&&colors.includes(part.material.color.getHex()));
  if(parts.length<2)return;
  const wood=batchRigid(new T.Group().add(...parts));
  for(const mesh of wood.children){
    if(!(mesh instanceof T.Mesh&&mesh.material instanceof T.MeshLambertMaterial))throw Error('木料合批材质异常');
    const {position:p,normal:n}=mesh.geometry.attributes,uv=new Float32Array(p.count*2);
    for(let i=0;i<p.count;i++){
      const x=p.getX(i),y=p.getY(i),z=p.getZ(i);
      const horizontal=Math.abs(n.getY(i))>.7;
      uv[2*i]=horizontal?x*.44:(Math.abs(n.getX(i))>.7?z:x)*.47;
      uv[2*i+1]=horizontal?z*1.66:y*2.64;
    }
    mesh.geometry.setAttribute('uv',new T.BufferAttribute(uv,2));
    mesh.material.map=timberGrain??=woodMap();
  }
  r.g.add(wood);
}

function pegboard(r:ShopRoom){
  r.add(walnut,0,13.6,1.51,9.3,3.02,.19);
  r.add(board,0,13.48,1.84,9.14,2.16,.084);
  if(typeof document==='undefined')return;
  const canvas=document.createElement('canvas');
  canvas.width=1024;canvas.height=256;
  const c=canvas.getContext('2d')!;
  const shade=c.createLinearGradient(0,0,0,256);
  for(const [k,col] of [[0,'#342e28'],[.17,'#807971'],[.76,'#555755'],[1,'#262927']] as const)shade.addColorStop(k,col);
  c.fillStyle=shade;c.fillRect(0,0,1024,256);
  for(let x=9;x<1024;x+=15)for(let y=8;y<256;y+=15){
    c.fillStyle='#dad6cb50';c.fillRect(x-2,y,4,3);
    c.fillStyle='#181716a6';c.fillRect(x-2,y-2,4,4);
  }
  // Soft imprints beneath the tools follow the different widths and grips.
  let edge=-4.52;
  for(const [id,w,angle] of toolBays){
    const x=512+(edge+w/2)*112;
    edge+=w;
    c.save();c.translate(x+4,117);c.rotate(id===1||id===2?.23:-angle);
    c.scale(id===1||id===2?48:w*62,id===1||id===2?81:44);
    const shadow=c.createRadialGradient(0,0,0,0,0,1);
    shadow.addColorStop(0,'#1e100aae');shadow.addColorStop(1,'#18100a00');
    c.fillStyle=shadow;c.fillRect(-1,-1,2,2);c.restore();
  }
  const map=new T.CanvasTexture(canvas);map.colorSpace=T.SRGBColorSpace;
  const panel=new T.Mesh(new T.PlaneGeometry(9.14,2.16),new T.MeshLambertMaterial({map}));
  panel.rotation.y=r.front;panel.position.set(...r.at(0,13.429,1.84));r.g.add(panel);
}

function toolWall(r:ShopRoom,models?:T.Object3D){
  pegboard(r);
  r.add(walnut,0,13.25,.416,9.28,.832,.845);
  r.round(top,0,13.24,.86,9.29,.078,.842,.019);
  r.round(oak,0,13.35,2.93,9.29,.134,.67,.024);
  r.add(brass,0,13.024,2.903,9.14,.018,.037);
  r.add(cream,0,13.16,2.834,9.03,.037,.148);
  // A continuous tool rest above the dovetailed drawer bank.
  r.add(walnut,0,13.324,1.102,9.184,.163,.224);
  r.round(oak,0,13.141,1.197,9.188,.061,.537,.011);
  r.add(brass,0,12.874,1.202,9.1,.021,.024);
  const samples=new T.Group();samples.name='WallTools';
  let edge=-4.52;
  for(const [level,width,angle] of toolBays){
    const u=edge+width/2;
    r.round(walnut,edge,13.362,1.966,.046,1.776,.168,.009);
    edge+=width;
    const entry=catalog.find(item=>item[3]===level);
    if(!entry)throw Error('工具陈列缺少商品 '+level);
    const [title]=entry;
    const w=Math.min(width-.139,1.092);
    r.round(brass,u,12.854,1.173,w+.06,.342,.091,.044);
    r.sign(title,u,12.804,1.173,w,.29,0x362c22,0xffefcf);
    for(const h of [.264,.601]){
      r.round(oak,u,12.825,h,width-.039,.313,.073,.014);
      for(const d of [-.137,.137])r.cyl(iron,u+d,12.757,h,.046,.071,'v');
      r.cyl(brass,u,12.719,h,.024,.317,'u');
    }
    // Fit the actual equipped mesh, including its pivot offset, into the bay.
    const sample=batchRigid(tool(level,models));
    sample.rotation.set(0,r.front,angle,'YXZ');
    const bounds=new T.Box3().setFromObject(sample,true);
    const size=bounds.getSize(new T.Vector3()),center=bounds.getCenter(new T.Vector3());
    const scale=Math.min((width-.18)/size.z,1.27/size.y,.74/size.x);
    sample.scale.setScalar(scale);
    sample.position.set(...r.at(u,13.374,2.047));
    sample.position.sub(new T.Vector3(bounds.max.x,center.y,center.z).multiplyScalar(scale));
    sample.traverse(m=>{
      if(!(m instanceof T.Mesh))return;
      if(!(m.material.color instanceof T.Color))throw Error('工具缺少颜色 '+title);
      m.castShadow=false;m.receiveShadow=true;
      // A soft fill from the rail above the wall, local to the shop copy.
      m.material=m.material.clone();
      m.material.color.multiplyScalar(1.86);
    });
    samples.add(sample);
    for(const side of [-1,1]){
      const p=u+side*size.z*scale*.19;
      const h=level===2?2.04:1.93+(p-u)*Math.tan(angle);
      r.cyl(iron,p,13.389,h,.052,.083,'v');
      r.cyl(brass,p,13.398-size.x*scale*.46,h,.026,.102+size.x*scale*.92,'v');
      r.cyl(brass,p,13.347-size.x*scale*.92,h+.042,.024,.112);
      r.orb(cream,p,13.347-size.x*scale*.92,h+.105,.029);
    }
  }
  r.round(walnut,edge,13.362,1.966,.046,1.776,.168,.009);
  r.g.add(samples);
}

function cashDesk(r:ShopRoom){
  r.round(walnut,0,11,.075,4.35,.15,1.536,.021);
  r.add(walnut,0,11,.431,4.211,.642,1.424);
  // Recessed walnut faces, raised rails and brass corner protectors.
  for(let j=-1;j<=1;j++){
    const x=j*1.305;
    r.add(0x69402b,x,10.287,.444,1.22,.468,.045);
    r.round(oak,x,10.257,.444,1.141,.378,.077,.033);
    for(const h of [.225,.659])r.add(top,x,10.242,h,1.171,.019,.024);
  }
  for(let j=-1.5;j<2;j++)r.round(oak,j*1.305,10.254,.428,.096,.641,.15,.019);
  for(const s of [-1,1]){
    r.cyl(walnut,s*2.086,10.294,.439,.104,.663);
    for(const h of [.185,.678])r.cyl(brass,s*2.086,10.294,h,.109,.05);
  }
  r.round(oak,0,11,.75,4.337,.088,1.555,.017);
  r.round(top,0,11,.831,4.446,.103,1.647,.032);
  r.round(walnut,0,11,.795,4.45,.042,1.65,.016);
  // Paper leaves, leather binding and a pencil on the writing pad.
  r.round(0x453a31,-1.24,10.845,.889,1.007,.017,.66,.007);
  r.add(0x784429,-1.328,10.861,.913,.702,.036,.466);
  for(const s of [-1,1]){
    const x=-1.328+s*.163;
    r.round(0xdccba8,x,10.861,.949,.317,.042,.437,.014).rotation.x=s*.051;
    for(let i=0;i<5;i++)r.add(0xa69173,x,10.727+i*.064,.971,.233,.004,.006);
  }
  r.stick(oak,-.913,10.655,.918,-.858,11.039,.918,.018);
  // Turned service bell, well below the tool silhouettes.
  r.cyl(iron,1.767,10.567,.919,.151,.072,'h',.139,20);
  r.cyl(brass,1.767,10.567,.955,.151,.016,'h',.151,20);
  r.orb(0xb48950,1.767,10.567,.958,.125,.113,.125);
  r.cyl(iron,1.767,10.567,1.068,.028,.063);
  r.cyl(brass,1.767,10.567,1.102,.046,.024);
}

function workbench(r:ShopRoom,side:number){
  const u=side*3.94;
  for(const i of [-1,0,1])r.round(i?top:0xa57952,u+i*.467,7,.783,.466,.126,3.883,.012);
  for(const x of [u-.509,u+.509]){
    r.add(walnut,x,7,.641,.161,.173,3.652);
    for(const v of [5.301,8.699]){
      r.round(oak,x,v,.364,.176,.728,.171,.015);
      r.add(iron,x,v,.071,.181,.115,.176);
      r.cyl(brass,x,v-.095,.636,.026,.025,'v');
    }
  }
  for(const s of [-1,1])r.add(oak,u+s*.226,7,.187,.437,.066,3.572);
  for(const v of [5.301,8.699]){
    r.add(walnut,u,v,.141,1.011,.113,.155);
    for(const s of [-1,1])r.stick(oak,u+s*.483,v,.417,u+s*.137,v,.698,.055);
  }
  r.add(walnut,u,3.36,.257,1.325,.514,2.29);
  r.round(oak,u,3.36,.564,1.415,.1,2.391,.02);
  for(const v of [2.827,3.893]){
    r.round(oak,u-side*.665,v,.296,.044,.383,1.041,.012);
    r.add(iron,u-side*.694,v,.392,.044,.039,.23);
  }
}

export function toolShop(r:ShopRoom,models?:T.Object3D){
  for(const side of [-1,1])workbench(r,side);
  for(let i=0;i<3;i++){
    r.round(i%2?0xab855d:0xba9974,-3.91,7.32,.901+.108*i,.58,.107,1.84-.12*i,.008);
  }
  r.add(0xb4906c,3.71,6.52,.894,.53,.094,2.13);
  for(const v of [5.83,7.21]){
    r.round(iron,3.248,v,.82,.079,.424,.105,.019);
    r.round(iron,3.384,v,.973,.356,.059,.112,.014);
    r.cyl(iron,3.517,v,.954,.075,.025);
    r.add(iron,3.371,v,.624,.308,.054,.085);
    r.cyl(brass,3.491,v,.672,.031,.226);
    r.stick(iron,3.491,v-.125,.566,3.491,v+.125,.566,.019);
  }
  cashDesk(r);toolWall(r,models);
  woodwork(r,[walnut,oak,top,0xab855d,0xba9974,0xb4906c,0xa57952]);
}
