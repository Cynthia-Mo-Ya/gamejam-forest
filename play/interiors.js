import * as T from './vendor/three.module.min.js';
import {batchRigid} from './batch.js';
import {tool} from './props.js';
import {petDisplay} from './pet-display.js';

// Leave shop entrances open. The large counter and display footprints
// are shared with storefronts in town-collision.js.
const palette={
  oak:0x8e502e,dark:0x38291f,edge:0x563527,cream:0xffdf9d,
  iron:0x344447,brass:0xe7a23c,glass:0x79b8b2,water:0x34859b,
  red:0xbd4b2d,green:0x286157,blue:0x41728d,denim:0x356f96,
  tan:0xd8a05d,fur:0xbf8053,pink:0xe2867b,paper:0xffe4ad
};
const mat=new Map();
const material=(color,rough=.7,metal=0)=>{
  const key=[color,rough,metal].join('/');
  if(!mat.has(key))mat.set(key,new T.MeshStandardMaterial({color,roughness:rough,metalness:metal}));
  return mat.get(key);
};
const glass=new T.MeshStandardMaterial({color:palette.glass,roughness:.16,metalness:.08,transparent:true,opacity:.48});

function cube(group,color,x,y,z,w,h,d,rough=.7,metal=0){
  const mesh=new T.Mesh(new T.BoxGeometry(w,h,d),material(color,rough,metal));
  mesh.position.set(x,y,z);mesh.castShadow=true;mesh.receiveShadow=true;group.add(mesh);return mesh;
}
function ball(group,color,x,y,z,rx,ry=rx,rz=rx){
  const mesh=new T.Mesh(new T.SphereGeometry(1,10,7),material(color));
  mesh.position.set(x,y,z);mesh.scale.set(rx,ry,rz);mesh.castShadow=true;mesh.receiveShadow=true;group.add(mesh);return mesh;
}
function rod(group,color,a,b,r=.045){
  const p=new T.Vector3(...a),q=new T.Vector3(...b),d=q.clone().sub(p);
  const mesh=new T.Mesh(new T.CylinderGeometry(r,r,d.length(),7),material(color,.48,.18));
  mesh.position.copy(p).add(q).multiplyScalar(.5);mesh.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),d.normalize());
  mesh.castShadow=true;group.add(mesh);return mesh;
}
function disc(group,color,x,y,z,r,axis='z'){
  const mesh=new T.Mesh(new T.CylinderGeometry(r,r,.14,12),material(color,.5,.08));
  mesh.position.set(x,y,z);if(axis==='z')mesh.rotation.x=Math.PI/2;else if(axis==='x')mesh.rotation.z=Math.PI/2;mesh.castShadow=true;group.add(mesh);return mesh;
}

// Local shop axes: u crosses the doorway and v travels inward.  Four shops
// face west and the pet lodge faces north, so this converts all furnishing
// code into one shared coordinate system.
function room(layout,kind,front='west'){
  const [x0,y0,x1,y1]=layout.buildings_minxy_maxxy[kind];
  const west=front==='west', width=west?y1-y0:x1-x0, depth=west?x1-x0:y1-y0;
  // Centre a 14 x 10 showroom within the actual room. The long walls
  // have 10 m of frontage, so compress the displays across the doorway.
  const across=width/14,deep=west?depth/10:1;
  const at=(u,v,h=0)=>{
    const x=west?x0+v*deep:(x0+x1)/2+u*across;
    const y=west?(y0+y1)/2+u*across:y0+v;
    return [x-96,layout.__ground(x,y)+h,y-64];
  };
  const g=new T.Group();
  const add=(color,u,v,h,w,high,d,rough,metal)=>{
    const [x,y,z]=at(u,v,h);
    return cube(g,color,x,y,z,west?d*deep:w*across,high,west?w*across:d*deep,rough,metal);
  };
  const orb=(color,u,v,h,a,b,c)=>{const [x,y,z]=at(u,v,h);return ball(g,color,x,y,z,west?c:a,b,west?a:c);};
  const stick=(color,u,v,h,U,V,H,r=.045)=>rod(g,color,at(u,v,h),at(U,V,H),r);
  const pad=(color,u,v,h,r)=>disc(g,color,...at(u,v,h),r,"y");
  const plate=(color,u,v,h,r)=>{const [x,y,z]=at(u,v,h);return disc(g,color,x,y,z,r,west?'x':'z');};
  return {g,add,orb,stick,plate,pad,width,depth,at};
}

function shelf(r,u,v,span,levels=3,color=palette.oak){
  r.add(color,u,v,.62,span,.12,.48);r.add(color,u,v,1.55,span,.12,.48);
  r.add(color,u,v,2.42,span,.12,.48);
  for(const side of [-1,1])r.add(palette.dark,u+side*(span/2-.12),v,1.5,.16,2.14,.44);
}
function crate(r,u,v,h=.58,color=palette.tan){
  r.add(color,u,v,h,1.02,.78,.88);
  for(const a of [-.34,0,.34])r.add(palette.oak,u+a,v-.453,h, .052,.59,.05);
}
function lamp(r,u,v){
  r.stick(palette.iron,u,v,3.45,u,v,2.87,.05);
  r.add(palette.brass,u,v,2.76,.38,.18,.38,.35,.35);
  r.orb(0xffed9d,u,v,2.62,.13,.14,.13);
}

function toolShop(r,toolModels){
  // Back saw wall and low sales counter.  Hand tools make the function legible
  // even when the shop is viewed from its doorway.
  r.add(palette.dark,0,9.56,2.05,12.15,2.94,.20);
  for(let i=-5;i<=5;i++){
    const u=i*.91;
    r.stick(palette.iron,u,9.37,2.55,u,9.37,1.23,.035);
    r.stick(i%2?palette.red:palette.green,u-.18,9.20,1.55,u+.24,9.20,2.15,.07);
    r.plate(palette.brass,u+.28,9.11,2.27,.105);
  }
  r.stick(palette.cream,-4.25,9.13,2.75,-3.35,9.13,1.25,.07);
  r.stick(palette.cream,-3.35,9.13,1.25,-2.45,9.13,2.75,.07);
  r.add(palette.oak,0,7.85,1.08,6.1,.18,1.04);r.add(palette.edge,0,8.23,1.61,6.28,.64,.42);
  for(const u of [-2.65,2.65])r.add(palette.dark,u,7.97,.55,.22,1.28,.68);
  shelf(r,-5.62,5.75,1.95);crate(r,-5.63,5.45);crate(r,-5.63,6.38,1.41,palette.red);
  r.add(palette.green,4.82,7.55,1.18,1.5,1.65,.52);r.stick(palette.brass,4.45,7.25,1.12,5.15,7.25,1.12,.06);
  for(const [i,u] of [-3,0,3].entries()){
    const sample=tool(i+2,toolModels);sample.scale.setScalar(1.85);sample.rotation.y=-Math.PI/2;
    sample.position.set(...r.at(u,7.65,1.18));r.g.add(sample);
  }
  lamp(r,-3.9,7.6);lamp(r,3.9,7.6);
}

function garage(r){
  // A service bay remains a broad open aisle down the middle.
  r.add(palette.dark,0,9.55,2.0,12.4,3.2,.22);
  for(const u of [-4.6,-2.9,2.9,4.6]){r.plate(0x20272a,u,9.25,1.23,.64);r.plate(palette.cream,u,9.15,1.23,.40);}
  for(const u of [-5.45,5.45]){
    r.add(palette.red,u,6.65,1.52,.42,2.94,.5);r.add(palette.brass,u,6.65,3.01,.63,.17,.65);
    r.stick(palette.iron,u,6.65,2.84,u,8.82,1.05,.055);
  }
  r.add(palette.iron,0,7.85,.45,4.5,.2,1.24);r.add(palette.tan,0,7.85,1.18,4.36,.18,.7);
  for(const u of [-1.65,-.55,.55,1.65])r.plate(0x2b3030,u,7.55,.75,.38);
  shelf(r,-5.58,3.72,1.76);for(const h of [.8,1.72,2.58])r.plate(0x1d2526,-5.55,3.43,h,.37);
  crate(r,5.42,4.1);r.add(palette.blue,5.45,5.4,.76,1.42,.54,.74);
  lamp(r,-3.8,7.2);lamp(r,3.8,7.2);
}

function petShop(r){
  // The plinth and backdrop fit the 12 m x 1.55 m Shop_Kennels collider.
  r.add(palette.edge,0,11.14,.38,11.96,.76,1.39);
  r.add(palette.oak,0,11.12,.38,12,.57,1.38);
  r.add(palette.tan,0,11.07,.79,12,.12,1.32);
  r.add(palette.dark,0,11.669,1.94,12,2.22,.05);
  r.add(palette.oak,0,11.54,3.1,12.12,.16,.4);
  r.add(palette.cream,0,11.47,3.01,12,.065,.21);
  for(const u of [-5.94,-3,0,3,5.94]){
    r.add(palette.oak,u,11.5,1.92,.12,2.17,.23);
    r.add(palette.tan,u,11.49,2.87,.18,.17,.27);
    r.add(palette.edge,u,10.46,.38,.12,.66,.10);
  }
  r.add(palette.iron,-5.55,6.35,1.55,.22,2.6,4.45);
  r.add(palette.water,-5.21,6.35,1.64,.12,1.95,3.12);r.add(palette.glass,-5.04,6.35,1.66,.14,2.05,3.27,.16,.15);
  for(let i=0;i<5;i++){
    const v=5.3+i*.51,h=1.52+.39*Math.sin(i*5);
    r.orb(i%2?palette.brass:palette.red,-4.91,v,h,.08,.12,.21);
    r.orb(palette.cream,-4.91,v-.21,h,.04,.145,.07);
  }
  r.add(palette.oak,5.42,6.58,1.22,1.36,.19,4.3);r.stick(palette.tan,5.42,6.58,1.42,5.42,6.58,2.93,.08);
  for(const y of [1.48,2.02,2.55])r.orb(palette.pink,5.42,6.58,y,.25,.06,.25);
  lamp(r,-3,9.9);lamp(r,3,9.9);
}

function denimShop(r){
  r.add(palette.blue,0,9.52,2.05,12.2,3.14,.24);
  for(const u of [-4.5,-1.5,1.5,4.5]){
    r.stick(palette.brass,u-.86,9.20,2.62,u+.86,9.20,2.62,.04);
    for(let j=-1;j<=1;j++){
      r.add(j===0?palette.denim:0x5a93b1,u+j*.52,9.08,1.72,.68,1.35,.16);
      r.add(palette.cream,u+j*.52,8.96,1.08,.43,.10,.18);
    }
  }
  // Three mannequins identify the jeans and butt-upgrade shop at a glance.
  for(const u of [-3.55,0,3.55]){
    r.pad(palette.dark,u,6.9,.10,.6);r.orb(0xeab083,u,6.9,2.21,.27,.32,.24);
    r.add(palette.cream,u,6.9,1.64,.99,.65,.45);r.add(palette.dark,u,6.9,1.27,1.02,.14,.50);r.add(palette.brass,u,6.9,1.27,.18,.10,.56);for(const side of [-1,1]){
      r.add(palette.denim,u+.26*side,6.9,.71,.45,1.07,.41);
      r.add(0x5385a9,u+.26*side,6.9,.25,.47,.14,.44);
      r.add(palette.tan,u+.55*side,6.9,1.61,.14,.41,.36);
      r.add(palette.brass,u+.31*side,6.74,1.11,.16,.04,.13);
    }
  }
  r.add(palette.tan,-5.55,4.85,1.43,1.64,2.44,.54);r.add(palette.red,-5.55,4.55,2.39,1.72,.83,.08);
  shelf(r,5.45,5.75,1.6);for(let h of [.75,1.62,2.49])for(let u of [4.93,5.43,5.93])r.add(palette.denim,u,5.53,h,.42,.20,.44);
  lamp(r,-3.8,7.7);lamp(r,3.8,7.7);
}

function prizeShop(r){
  r.add(palette.red,0,9.52,2.04,12.2,3.16,.24);
  shelf(r,-5.48,6.75,1.66);shelf(r,5.48,6.75,1.66);
  for(const side of [-1,1])for(const h of [.77,1.65,2.5]){
    r.add(side<0?palette.green:palette.blue,side*5.48,6.52,h,1.11,.31,.49);
    r.orb(palette.cream,side*5.48,6.36,h+.16,.19,.20,.19);
  }
  // Ticket counter and a big transparent raffle drum.
  r.add(palette.oak,0,7.85,1.05,5.3,.22,1.08);r.add(palette.edge,0,8.1,1.56,5.5,.68,.45);
  r.add(palette.brass,0,7.54,1.70,2.55,.20,.2);r.stick(palette.iron,0,6.05,.88,0,6.05,2.04,.075);
  const [x,y,z]=r.at(0,6.05,2.2);const drum=new T.Mesh(new T.SphereGeometry(.92,14,9),glass);drum.position.set(x,y,z);drum.scale.set(1,.72,1);r.g.add(drum);
  for(let i=0;i<13;i++){
    const a=i*2.399;const [px,py,pz]=r.at(.55*Math.cos(a),6.05+.55*Math.sin(a),2.2+.21*Math.sin(a*3));
    ball(r.g,i%3?palette.paper:palette.red,px,py,pz,.11,.08,.11);
  }
  r.add(palette.iron,0,6.05,1.12,1.82,.55,1.06);r.add(palette.brass,0,6.05,.68,2.12,.13,1.28);
  for(const i of [-2,-1,0,1,2]){
    const u=i*1.9;
    r.add(palette.tan,u,9.25,.72,.86,1.34,.25);
    r.add(palette.brass,u,9.05,1.36,1.13,.14,.65);
    r.orb(i%2?palette.blue:palette.cream,u,9,1.86,.46,.46,.46);
    r.orb(palette.red,u,9,2.22,.3,.18,.27);
  }
  lamp(r,-3.75,7.7);lamp(r,3.75,7.7);
}

export function dressShops(scene,layout,ground,pets,toolModels){
  // Keep ground passed in from world.js rather than importing the terrain
  // module.  It makes this renderer testable with a flat ground function.
  layout={...layout,__ground:ground};
  const specs=[['tools','west',toolShop],['garage','west',garage],['pets','north',petShop],['denim','west',denimShop],['prize','west',prizeShop]];
  const groups=[];
  let lodge,updatePets;
  for(const [kind,front,build] of specs){
    const r=room(layout,kind,front);build(r,toolModels);const group=batchRigid(r.g,new Set(r.g.children.filter(m=>m.material?.transparent)));
    group.name='Interior_'+kind;group.userData.anchor=new T.Vector3(...r.at(0,r.depth*.5,1.4));
    // Attach the skinned meshes after batching. The frog has separate,
    // untextured eyes that must keep their original bones and skin weights.
    if(kind==='pets'){
      lodge=group;
      updatePets=petDisplay(r,pets);
    }
    scene.add(group);groups.push(group);
  }
  const key=new T.PointLight(0xffd799,0,13,2);scene.add(key);
  return (camera,dt=0)=>{
    key.intensity=0;
    for(const group of groups){
      const d2=camera.position.distanceToSquared(group.userData.anchor);
      group.visible=d2<52*52;
      if(group===lodge)updatePets(d2<24*24,dt);
      if(d2<18*18){
        key.position.copy(group.userData.anchor);
        key.position.y+=1.1;
        if(group===lodge)key.position.z+=1.9;
        key.intensity=(group===lodge?17:10)*T.MathUtils.smoothstep(18-Math.sqrt(d2),0,7);
      }
    }
  };
}
