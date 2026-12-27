import type {Skin} from '../model.ts';
import type {ShopRoom} from './shop-kit.ts';
import * as T from '../../vendor/three.module.min.js';
import {denimDye,denimSample} from '../actors/denim.ts';
import {jeans,jeanStands} from '../../../packages/gameplay/jeans.ts';
import {woodwork} from './tool-decor.ts';

const walnut=0x583b2d,oak=0x916245,top=0xb8895f,iron=0x363534,hide=0x965633;
const brass=0xc9995d,thread=0xd7b580;

// Match the shadow and folded stock to the cut on each stand.
const displayCuts:Record<number,{shadow:number;folds:number}>={
  2:{shadow:129,folds:1},
  3:{shadow:140,folds:1},
  4:{shadow:95,folds:2}
};

// Share one sheet of linen inserts with soft shadows under each cut.
function linen(r:ShopRoom){
  if(typeof document==='undefined')return;
  const canvas=document.createElement('canvas'),positions:number[]=[],uv:number[]=[],indices:number[]=[];
  canvas.width=256*jeanStands.length;canvas.height=512;
  const c=canvas.getContext('2d')!;
  jeanStands.forEach((u,i)=>{
    c.save();c.translate(i*256,0);c.beginPath();c.rect(0,0,256,512);c.clip();
    const base=c.createLinearGradient(0,0,0,512);
    for(const [k,color] of [[0,'#9b8163'],[.14,'#e7d7bb'],[.7,'#d6c3a2'],[1,'#a99478']] as const)base.addColorStop(k,color);
    c.fillStyle=base;c.fillRect(0,0,256,512);
    for(let j=0;j<512;j+=2){
      c.fillStyle='rgba(93,59,38,'+(.078+.052*Math.cos(j*32))+')';
      c.fillRect(0,j,256,1);c.fillRect(j,0,1,512);
    }
    const shade=(x:number,y:number,rx:number,ry:number)=>{
      c.save();c.translate(x,y);c.scale(rx,ry);
      const halo=c.createRadialGradient(0,0,0,0,0,1);
      halo.addColorStop(0,'#38231083');halo.addColorStop(.55,'#38231044');halo.addColorStop(1,'#38231000');
      c.fillStyle=halo;c.fillRect(-1,-1,2,2);c.restore();
    };
    const length=displayCuts[jeans[i][3]].shadow;
    shade(128,184,129,99);
    for(const x of [88,168])shade(x,204+length,42,length+21);
    c.restore();
    const j=i*4;
    for(const [s,t] of [[-1,-1],[1,-1],[1,1],[-1,1]]){
      positions.push(...r.at(u+s*.711,10.457,1.61+t*1.248));
      uv.push((i+(s<0?.002:.998))/jeanStands.length,t<0?0:1);
    }
    indices.push(j,j+1,j+2,j,j+2,j+3);
  });
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));geo.setIndex(indices);geo.computeVertexNormals();
  const map=new T.CanvasTexture(canvas);map.colorSpace=T.SRGBColorSpace;map.anisotropy=4;
  r.g.add(new T.Mesh(geo,new T.MeshLambertMaterial({map})));
}

function hanger(r:ShopRoom,u:number,v:number){
  // A curved wire hook over the brass stud, and a pair of hinged clips.
  r.cyl(iron,u,v+.388,2.712,.095,.056,'v');
  r.cyl(brass,u,v+.147,2.712,.033,.501,'v');
  r.cyl(brass,u,v-.107,2.712,.056,.022,'v');
  const hook=r.add(brass,u,v,2.707,1,1,1);
  hook.geometry=new T.TorusGeometry(.057,.011,5,15,4.58);
  hook.rotation.set(0,r.front,.11,'YXZ');
  r.cyl(brass,u,v,2.617,.012,.116);
  r.round(oak,u,v,2.526,1.094,.089,.114,.025);
  r.add(top,u,v-.054,2.541,1.021,.012,.012);
  for(const side of [-1,1]){
    const x=u+side*.392;
    r.add(iron,x,v,2.462,.045,.102,.064);
    r.round(brass,x,v-.072,2.409,.061,.036,.302,.01);
    r.cyl(iron,x,v-.218,2.404,.027,.115,'u');
    r.round(brass,x,v-.225,2.358,.09,.105,.043,.009);
    r.add(hide,x,v-.244,2.321,.095,.042,.02);
    r.cyl(thread,x,v-.25,2.372,.014,.011,'v');
  }
}

// Mitered plinth with a shallow drawer and a looped leather pull.
function displayCase(r:ShopRoom,u:number,v:number){
  r.add(walnut,u,v,.055,1.423,.11,.972);
  r.round(walnut,u,v,.194,1.566,.237,1.036,.019);
  r.round(oak,u,v-.52,.196,1.463,.19,.057,.012);
  r.round(top,u,v,.339,1.618,.074,1.149,.014);
  r.add(walnut,u,v-.564,.321,1.567,.012,.017);
  r.add(hide,u,v-.574,.176,.186,.048,.022);
  for(const side of [-1,1]){
    r.add(hide,u+side*.114,v-.565,.198,.082,.048,.023).rotation.x=side*-.55;
    r.cyl(brass,u+side*.144,v-.574,.216,.018,.024,'v');
    r.round(oak,u+side*.738,v+.391,1.639,.077,2.611,.153,.014);
    for(const h of [.472,2.774])r.cyl(brass,u+side*.738,v+.311,h,.017,.024,'v');
  }
  r.add(walnut,u,v+.482,1.636,1.547,2.61,.131);
  r.round(oak,u,v+.161,2.893,1.614,.112,.791,.019);
  r.add(top,u,v+.156,2.952,1.579,.034,.758);
  r.add(brass,u,v-.229,2.885,1.522,.013,.024);
  r.add(0xf9e1b8,u,v+.186,2.836,1.345,.021,.163);
}

// Folded stock uses the same dye as the hanging sample. A rolled crease,
// contrast seam and riveted leather patch show which edge is the waist.
function folded(r:ShopRoom,color:number,u:number,v:number,h:number){
  r.round(color,u,v,h+.059,.747,.118,.563,.049).name='FoldedDenim';
  r.round(color,u-.009,v-.229,h+.071,.744,.074,.173,.033);
  for(let i=-6;i<=6;i++)r.add(thread,u+i*.05,v-.316,h+.074,.032,.006,.005);
  r.round(hide,u+.182,v-.313,h+.074,.145,.061,.011,.005);
  for(const x of [.126,.238])r.cyl(brass,u+x,v-.322,h+.075,.007,.008,'v');
}

function jeansDisplay(r:ShopRoom,body:Skin|undefined,u:number,index:number){
  const v=10.05,belt=2.354;
  const [name,,,id]=jeans[index],{folds}=displayCuts[id];
  displayCase(r,u,v);hanger(r,u,v);
  r.round(walnut,u,v-.19,2.949,1.528,.383,.129,.061);
  r.round(brass,u,v-.253,2.949,1.478,.34,.034,.017);
  r.sign(name,u,v-.274,2.949,1.445,.314,0x252e36,0xffebc7);
  const sample=denimSample(id,body);
  sample.rotation.y=r.front;
  // Hang the fabric flatter than it sits on the rounded character.
  sample.scale.set(1.772,1.894,.689);
  sample.position.set(...r.at(u,v,belt));
  sample.traverse(part=>{
    if(!(part instanceof T.Mesh))return;
    if(!(part.material.emissive instanceof T.Color))throw Error('展示服装缺少自发光材质');
    // Preserve the original twill shader and its cutPoint attribute. A
    // little reflected light keeps the indigo legible under the canopy.
    part.material.emissive.copy(part.material.color);
    part.material.emissiveIntensity=Math.min(.71,.23+.021/part.material.color.g);
  });
  r.g.add(sample);
  const dye=denimDye(id);
  for(let i=0;i<folds;i++)folded(r,dye,u-.058+i*.084,v-.139+i*.027,.376+i*.118);
  return dye;
}

function sideDrawer(r:ShopRoom,u:number,v:number,h:number,d:number,height:number){
  const side=Math.sign(u),x=u-side*.625;
  r.round(oak,x,v,h,.061,height,d,.016);
  for(const i of [-1,1])r.cyl(iron,x-side*.049,v+i*.11,h,.034,.045,'u');
  r.cyl(brass,x-side*.073,v,h,.019,.258,'v');
}

function worktable(r:ShopRoom,u:number){
  r.round(top,u,7,.811,1.412,.118,3.889,.024);
  r.add(walnut,u,7,.399,1.193,.727,3.683);
  for(const v of [6.085,7.915]){
    sideDrawer(r,u,v,.288,1.785,.337);
    sideDrawer(r,u,v,.6,1.785,.248);
  }
  for(const side of [-1,1]){
    r.add(oak,u,7+side*1.845,.423,1.077,.523,.039);
    r.add(top,u,7+side*1.871,.646,1.078,.027,.032);
  }
}

function sewingMachine(r:ShopRoom,dye:number){
  // Feed denim through the needle, with a finished seam over the edge.
  r.round(iron,-3.91,3.37,.832,.562,.083,1.337,.021);
  r.add(dye,-3.638,3.083,.887,.819,.029,.537);
  r.add(dye,-3.241,3.083,.701,.025,.371,.537);
  for(let j=0;j<10;j++)r.add(thread,-3.226,3.282,.543+j*.036,.008,.023,.009);
  r.cyl(iron,-3.92,3.737,1.096,.17,.486,'h',.127);
  r.round(iron,-3.92,3.406,1.363,.264,.218,.962,.083);
  r.cyl(iron,-3.92,3.064,1.245,.123,.308);
  r.cyl(brass,-3.92,3.064,1.117,.128,.031);
  r.stick(brass,-3.92,3.064,.9,-3.92,3.064,1.13,.018);
  r.ring(iron,-3.92,3.962,1.363,.185,.028);
  r.stick(brass,-3.92,3.782,1.363,-3.92,4.03,1.363,.044);
  for(let i=0;i<3;i++){
    const x=.181*Math.sin(i*Math.PI/3),y=.181*Math.cos(i*Math.PI/3);
    r.stick(iron,-3.92-x,3.962,1.363-y,-3.92+x,3.962,1.363+y,.018);
  }
  r.cyl(thread,-3.92,3.624,1.553,.057,.154);
  for(const h of [1.477,1.632])r.cyl(oak,-3.92,3.624,h,.074,.019);
  r.stick(thread,-3.9,3.624,1.594,-3.9,3.078,1.466,.005);
}

function cupboards(r:ShopRoom){
  for(const side of [-1,1]){
    const u=side*3.94,h=side<0?.69:.401;
    r.add(walnut,u,3.36,h/2,1.223,h,2.223);
    for(const v of [2.83,3.89])sideDrawer(r,u,v,h/2,1.014,h-.134);
    r.round(side<0?top:0x897b6b,u,3.36,h+.05,1.401,.102,2.372,.032);
  }
  r.add(walnut,0,13.27,.354,9.185,.708,.788);
  r.add(oak,0,13.25,.748,9.272,.09,.825);
  for(let i=-2;i<=2;i++){
    r.add(oak,i*1.814,12.855,.373,1.793,.558,.042);
    r.cyl(brass,i*1.814,12.824,.532,.037,.047,'v');
  }
}

export function denimShop(r:ShopRoom,body?:Skin){
  const dyes=jeanStands.map((u,index)=>jeansDisplay(r,body,u,index));
  linen(r);cupboards(r);sewingMachine(r,dyes[1]);
  worktable(r,-3.94);worktable(r,3.94);
  dyes.forEach((dye,i)=>folded(r,dye,3.91+.022*i,6.26+.042*i,.87+.118*i));
  woodwork(r,[oak,walnut,top]);
}
