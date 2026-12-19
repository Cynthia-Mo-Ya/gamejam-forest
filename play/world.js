import {guardian} from './bears.js';
import {plantForest} from './forest.js';
import {sunlitValley} from './valley.js';
import {RoundedBoxGeometry} from './vendor/RoundedBoxGeometry.js';
import * as T from './vendor/three.module.min.js';
import {tool, vehicle, pet} from './props.js';

const {cos,sin,PI,exp,hypot}=Math;
const smooth=t=>(t=Math.max(0,Math.min(1,t)),t*t*(3-2*t));
const active=(t,l,h,f)=>smooth((t-l)/f)*smooth((h-t)/f);
export function surface(layout,x,y) {
  let mid=layout.river_axis[0][0];
  for (let j=1;j<layout.river_axis.length;++j) {
    const [u,v]=layout.river_axis[j-1],[a,b]=layout.river_axis[j];
    mid=u+(a-u)*(y-v)/(b-v);
    if(y<=b)break;
  }
  const d=Math.abs(x-mid);
  if (x>=13&&x<=27&&y>=89&&y<=101) return .29;
  if(d<8.5) return Math.abs(y-51)<=7||Math.abs(y-72)<=3.5?.11:-.75*(1-smooth((d-5.4)/2.6));
  if(x>layout.nodes.T.x-12&&x<layout.width-2&&y>21&&y<114)return .08;
  let h=1.28+.76*sin(x*.102+y*.085)+.5*cos(y*.178-x*.047);
  h+=3.95*exp(-(((x-32)/23)**2+((y-25)/17)**2))+2.2*exp(-(((x-69)/36)**2+((y-15)/12)**2));
  h*=.18+.82*smooth((hypot(x-84,y-70)-9)/10);
  const z=h*active(x,1,124,19)*active(y,0,82,12)*smooth((d-8)/7);
  const dy=y-(x<65?100:x<77?100-(x-65)/6:x<90?98+(x-77)*3/13:101);
  const hill=3.1*exp(-(((x-76)/6.4)**2))+.16*exp(-(((x-83)/4)**2))*sin((x-76)*2.1);
  const slope=active(x,54,96,9)*hill*(.27+.73*smooth((3.9-dy)/7.8))+active(x,111,117,3)*1.05*smooth((2.25-dy)/4.5);
  const hills=active(x,129,267,21)*(1.95+1.55*sin(.09*x+.026*y)+.48*cos(.14*x-.05*y));
  return z+slope*active(dy,-12,13,7)+hills+.055;
}

function block(g,color,x,y,z,w,h,d) {
  const mesh=new T.Mesh(new RoundedBoxGeometry(w,h,d,2,.22*Math.min(w,h,d)),new T.MeshLambertMaterial({color}));
  mesh.position.set(x,y,z);g.add(mesh);return mesh;
}
function hero() {
  const g=new T.Group(),shirt=0xe25b30,blue=0x244d69,skin=0xe8a778;
  block(g,shirt,0,1.10,0,.62,.73,.4);
  block(g,blue,0,.77,-.12,.58,.22,.23);
  for (let i of [-1,1]) {
    block(g,blue,i*.17,.42,0,.26,.62,.29);
    block(g,0x46302b,i*.17,.13,.06,.29,.24,.43);
    block(g,shirt,i*.40,1.12,0,.19,.52,.27);
    block(g,skin,i*.40,.82,.04,.18,.19,.22);
    block(g,blue,i*.19,1.17,-.20,.075,.56,.05);
  }
  block(g,skin,0,1.65,0,.54,.52,.52);
  block(g,0x543128,0,1.73,-.18,.58,.39,.24);
  block(g,0x148784,0,1.96,0,.65,.24,.63);
  block(g,0x115d59,0,1.86,.39,.64,.07,.33);
  return g;
}
function logMesh(){
  const g=new T.Group();
  for(const [l,r,col] of [[2.4,.21,0x814128],[2.412,.178,0xf6bc6f],[2.42,.1,0xc68442]]) {
    const m=new T.Mesh(new T.CylinderGeometry(r,r,l,10),new T.MeshLambertMaterial({color:col}));
    m.rotation.z=PI/2;g.add(m);
  }
  return g;
}
function label(text,primary) {
  const c=document.createElement('canvas'); c.width=384;c.height=96;
  const ctx=c.getContext('2d');ctx.beginPath();ctx.roundRect(6,6,372,84,36);
  ctx.fillStyle=primary?'#f6af36':'#123c36eb';ctx.fill();
  ctx.fillStyle=primary?'#1e3028':'#fff4db';ctx.textAlign='center';ctx.textBaseline='middle';
  ctx.font='bold 46px "Microsoft YaHei",sans-serif';ctx.fillText(text,192,48);
  const tex=new T.CanvasTexture(c);tex.colorSpace=T.SRGBColorSpace;
  const m=new T.Sprite(new T.SpriteMaterial({map:tex,depthWrite:false,transparent:true}));
  m.scale.set(4.5,1.125,1);return m;
}
export function makeWorld(canvas,layout,model,s){
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(70,1,.04,280);
  const renderer=new T.WebGLRenderer({canvas,antialias:true,powerPreference:'high-performance'});
  const resize=()=>{
    const w=innerWidth,h=innerHeight;
    const pixels=matchMedia('(pointer:coarse)').matches?1200000:2300000;
    renderer.setPixelRatio(Math.min(1.55,devicePixelRatio,Math.sqrt(pixels/(w*h))));
    renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix();
  };
  resize();window.addEventListener('resize',resize);
  scene.add(camera,model);
  const g=(x,y)=>surface(layout,x,y), names={};
  model.traverse(o=>{names[o.name]=o;
    if(o.name.match(/^Vehicle_(RedLoaded|TealHalf|HandCart)_body$/))o.visible=false;
  });
  const people=hero(),load=logMesh(),held=load.clone(),ghost=load.clone();
  scene.add(people,held);camera.add(ghost);ghost.scale.setScalar(.55);ghost.position.set(0,-.32,-.64);
  const base=new T.Group();camera.add(base);
  const spawn=(o,x,y,h=0)=>o.position.set(x-96,g(x,y)+h,y-64);
  const units=s.bears.map(b=>{
    names['Animal_'+b.id].visible=false;
    const obj=new T.Group();obj.add(guardian(b.kind));scene.add(obj);return obj;
  });
  const telegraphs=units.map(()=>{
    const m=new T.Mesh(new T.RingGeometry(.91,1,48),new T.MeshBasicMaterial({color:0xff5430,transparent:true,opacity:.87,depthWrite:false,side:T.DoubleSide}));
    m.rotation.x=-PI/2;scene.add(m);return m;
  });
  const weapon=new T.Group();people.add(weapon);weapon.position.set(-.44,.95,.22);
  const light=sunlitValley(scene,layout,names,g,renderer);
  const {trees,update,sync}=plantForest(scene,layout,names,g);
  const bees=s.bees.map(b=>names['Bees_'+String(b.index).padStart(3,'0')]);
  const beeHome=bees.map(o=>o.position.clone());
  const coinMat=new T.MeshBasicMaterial({color:0xffcf4d});
  const ring=new T.Mesh(new T.RingGeometry(.62,.76,32),coinMat);ring.rotation.x=-PI/2;scene.add(ring);
  const arrow=new T.Mesh(new T.ConeGeometry(.30,.53,5),coinMat);arrow.rotation.z=PI;scene.add(arrow);
  const shadows=[];
  for (let i=0;i<units.length+2;i++){
    const m=new T.Mesh(new T.CircleGeometry(1,18),new T.MeshBasicMaterial({color:0x392c28,transparent:true,opacity:.29,depthWrite:false}));
    m.rotation.x=-PI/2;m.scale.set(i===0?.65:1.25,i===0?.45:.9,1);scene.add(m);shadows.push(m);
  }
  const town=[];
  for(const id of 'LYZIVT'){
    const n=layout.nodes[id],m=label(n.name,id==='T');spawn(m,n.x,n.y,4.3);scene.add(m);town.push(m);
  }
  const cartLabel=label('我的车',true);cartLabel.scale.set(1.78,.45,1);scene.add(cartLabel);
  let cart,partner,oldTool,oldRide,oldPet,phase=0,bag=[],spare=[],far=0;
  const stump=new T.Mesh(new T.CylinderGeometry(.32,.4,.34,8),new T.MeshLambertMaterial({color:0xad6437}));
  const trunks=[];
  const aim=new T.Vector3(),out=new T.Vector3();
  return function draw(dt,controls,t,preview=false){
    if(oldTool!==s.axe){oldTool=s.axe;weapon.clear();weapon.add(tool(s.axe));base.clear();base.add(tool(s.axe));base.scale.setScalar(s.axe===1?.55:.78);
      const hand=block(base,0xd78350,.018,-.064,.064,.213,.20,.15);hand.rotation.z=-.15;
      block(base,0x255c4d,.035,-.24,.085,.21,.24,.20);
      if(s.axe===1){
        const thumb=block(base,0xf3ac72,.095,.03,.096,.096,.19,.115);thumb.rotation.z=-.5;
        for(let i=0;i<3;i++)block(base,0xe99660,-.072,-.083+.052*i,.111,.133,.055,.077);
      }}
    if(oldRide!==(s.ride||1)){
      oldRide=s.ride||1;if(cart)scene.remove(cart);cart=vehicle(oldRide);if(oldRide===5)cart.scale.setScalar(1.28);bag=[];scene.add(cart);
    }
    if(oldPet!==s.pet){oldPet=s.pet;if(partner)scene.remove(partner);partner=s.pet?pet(s.pet):null;if(partner)scene.add(partner)}
    const speed=hypot(controls.forward||0,controls.right||0),bob=sin(phase)*Math.min(1,speed);
    phase+=dt*10*speed;
    const c=cos(s.yaw),v=sin(s.yaw),truck=s.truck;
    const highlight=s.target??layout.nodes.E;
    spawn(ring,highlight.x,highlight.y,.10);spawn(arrow,highlight.x,highlight.y,2.7+.18*sin(3*t));
    ring.visible=arrow.visible=hypot(s.x-highlight.x,s.y-highlight.y)<34;
    spawn(cart,truck.x,truck.y,-.035);
    const roadPitch=Math.atan2(g(truck.x+cos(truck.yaw),truck.y+sin(truck.yaw))-g(truck.x-cos(truck.yaw),truck.y-sin(truck.yaw)),2);
    cart.rotation.set(0,-truck.yaw,roadPitch,'YXZ');spawn(shadows[1],truck.x,truck.y,.065);
    cartLabel.visible=!s.driving&&hypot(truck.x-s.x,truck.y-s.y)<32;
    spawn(cartLabel,truck.x,truck.y,2.74);
    const bed=cart.userData.bed||[-.6,.9,0];
    const rack=(pool,parent,index)=>{
      if(!pool[index]){pool[index]=load.clone();parent.add(pool[index])}return pool[index];
    };
    s.cargo.forEach((log,i)=>{
      const o=rack(bag,cart,i);o.position.set(bed[0],bed[1]+.19+.34*Math.floor(i/2),bed[2]+(i%2?.22:-.22));o.scale.setScalar(.8);
    });
    bag.forEach((m,i)=>m.visible=i<s.cargo.length);
    s.drops.forEach((d,i)=>{const o=rack(spare,scene,i);spawn(o,d.x,d.y,.26);o.rotation.y=.5;});
    spare.forEach((m,i)=>m.visible=i<s.drops.length);
    update(s,camera,t);
    trees.forEach((o,i)=>{
      if(!o)return;
      const tree=s.trees[i];
      if(tree.cut){
        if(!trunks[i]){trunks[i]=stump.clone();spawn(trunks[i],tree.x,tree.y,.14);scene.add(trunks[i]);tree.fall=0}
        tree.fall=Math.min(1,tree.fall+dt*1.6);
        o.rotation.z=tree.fall**2*1.5;o.visible=tree.fall<1;
      }else{
        if(trunks[i]){scene.remove(trunks[i]);trunks[i]=null}
        if(s.swing&&s.swingTree===i)o.rotation.z=sin(s.swing*24)*.037;
      }
    });
    units.forEach((o,i)=>{
      const b=s.bears[i],warning=telegraphs[i];
      o.visible=shadows[i+2].visible=b.visible&&hypot(s.x-b.x,s.y-b.y)<64;
      warning.visible=o.visible&&b.windup>0;
      if(!o.visible)return;
      spawn(o,b.x,b.y,-.035);spawn(shadows[i+2],b.x,b.y,.07);
      if(warning.visible){
        spawn(warning,b.x,b.y,.18);warning.scale.setScalar(3.5-.46*b.windup);
      }
      o.children[0].userData.animate(t+i*.67,b.walking,b.stun);
      const rear=b.windup||b.howl;
      o.rotation.set(rear?-.36:b.hit?-.49:0,PI/2-b.yaw,b.stun?.65:b.walking?.09*sin(t*11):.021*sin(t*2+i),'YXZ');
    });
    bees.forEach((o,i)=>{
      const b=s.bees[i];o.visible=b.active||!s.trees[b.index].cut;
      if(b.active)spawn(o,b.x,b.y,1.45);else o.position.copy(beeHome[i]);
      o.position.y+=.17*sin(t*4+i);o.rotation.y=t*(b.active?4:1.15);
    });
    if(partner){
      spawn(partner,s.x-v*1.2+c*.75,s.y+c*1.2+v*.75,Math.abs(bob)*.14);
      partner.rotation.y=PI/2-s.yaw;
    }
    const striking=s.strikeYaw!==null&&s.swing>0;
    const third=s.driving||s.chase||striking;
    far+=(Number(third)-far)*(1-exp(-dt*7));
    if(far<.004)far=0;
    const z=g(s.x,s.y),dx=s.x-96,dz=s.y-64;
    people.visible=far>.23&&(!s.driving||oldRide<5);
    people.position.set(dx,z+.05+Math.abs(bob)*.12,dz);people.rotation.y=PI/2-(striking?s.strikeYaw:s.yaw);
    if(s.driving){
      const seat=cart.userData.seat||[0,.9,0];
      people.position.set(...seat);cart.localToWorld(people.position);people.position.y-=.64;
    }
    spawn(shadows[0],s.x,s.y,.057);shadows[0].visible=!s.driving;
    held.visible=Boolean(s.carrying)&&people.visible;held.position.copy(people.position);held.position.y+=2.2;held.rotation.y=-s.yaw+PI/2;
    ghost.visible=!!s.carrying&&!third;
    const swing=sin(Math.min(1,(s.swing||0)/.32)*PI);
    if(striking&&s.driving){
      if(weapon.parent!==scene)scene.add(weapon);
      weapon.position.set(dx,z+1.5,dz);
      weapon.rotation.set(.5+swing*.8,PI/2-s.strikeYaw,-.6+swing,'YXZ');
      weapon.translateZ(1.55+1.2*swing);
    }else{
      if(weapon.parent!==people)people.add(weapon);
      weapon.position.set(-.44,.95,.22);
      weapon.rotation.set(.28+1.32*swing,PI-.92*swing,-.5+.95*swing,'XYZ');
    }
    weapon.visible=(!s.driving&&!s.carrying)||striking;
    weapon.scale.setScalar(.9+.36*swing);
    weapon.children[0].userData.swing?.(swing);
    base.children[0].userData.swing?.(swing);
    base.visible=!third&&!s.carrying&&far<.3;
    base.position.set(.46-.23*swing,-.291+.054*swing+bob*.022,-.67-.25*swing);
    base.rotation.set(-.39-swing*.87,.08,.29+swing*.87);
    const back=far*(s.driving?13:10),lift=far*(s.driving?9.2:9);
    camera.position.set(dx-back*c,z+1.68+lift+bob*.035,dz-back*v);
    aim.set(dx+c*(4-far*2.65),z+1.68+Math.tan(s.pitch||0)*4*(1-far)-far,dz+v*(4-far*2.65));
    camera.lookAt(aim);
    if(far>.01){
      // Fade nearby trees out of the tilted tracking camera's sight line.
      trees.forEach((o,i)=>{
        if(!o||s.trees[i].cut)return;
        const q=out.copy(o.position).sub(people.position),along=-q.x*c-q.z*v;
        if(along>0&&along<back+2&&Math.abs(q.x*v-q.z*c)<2.15)o.visible=false;
      });
    }
    if(preview){
      camera.position.set(35-96,g(35,89)+1.7,89-64);
      camera.lookAt(37.3-96,1.24,83-64);
      cartLabel.visible=base.visible=arrow.visible=ring.visible=false;
      light(camera,{x:35,y:89,yaw:-.84});
    }else light(camera,s,t);
    sync();
    renderer.render(scene,camera);
  };
}
