import * as T from './vendor/three.module.min.js';
import {RoundedBoxGeometry} from './vendor/RoundedBoxGeometry.js';
import {petCatalog} from './pet-catalog.mjs';

// Viewed from the north door, larger map X is screen left. Allow extra depth
// behind the raccoon for its tail and raise the curled-up cat on a cushion.
const stalls={
  Woodpecker:{u: 4.5,v:11.14,scale:1.36,angle: .37,tint:0xdcead2},
  Maodie:    {u: 1.5,v:11.03,scale:1.54,angle: .57,tint:0xcee7db},
  Raccoon:   {u:-1.5,v:10.86,scale:1.56,angle:-.50,tint:0xe4e7ca},
  Naiwa:     {u:-4.5,v:11.03,scale:1.65,angle:-.37,tint:0xb8e0d4}
};

function nameplate(room,u,title){
  if(typeof document==='undefined')return;
  const canvas=document.createElement('canvas');
  canvas.width=512;canvas.height=128;
  const ctx=canvas.getContext('2d');
  ctx.fillStyle='#14483f';ctx.fillRect(0,0,512,128);
  ctx.strokeStyle='#dfa761';ctx.lineWidth=4;ctx.strokeRect(9,9,494,110);
  ctx.fillStyle='#ffe9b0';ctx.textAlign='center';ctx.textBaseline='middle';
  ctx.font='700 77px "PingFang SC","Microsoft YaHei",sans-serif';
  ctx.fillText(title,256,67);
  for(const x of [41,471]){
    ctx.beginPath();ctx.arc(x,64,7,0,Math.PI*2);ctx.fill();
  }
  const map=new T.CanvasTexture(canvas);
  map.colorSpace=T.SRGBColorSpace;
  const sign=new T.Mesh(new T.PlaneGeometry(1.92,.48),new T.MeshBasicMaterial({map}));
  sign.rotation.y=Math.PI;
  sign.position.set(...room.at(u,10.412,.39));
  room.g.add(sign);
}

function softShadow(){
  if(typeof document==='undefined')return;
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=96;
  const ctx=canvas.getContext('2d'),gradient=ctx.createRadialGradient(48,48,0,48,48,48);
  gradient.addColorStop(0,'#301f19b0');gradient.addColorStop(.52,'#301f1966');gradient.addColorStop(1,'#301f1900');
  ctx.fillStyle=gradient;ctx.fillRect(0,0,96,96);
  return new T.MeshBasicMaterial({map:new T.CanvasTexture(canvas),transparent:true,depthWrite:false});
}

export function petDisplay(room,pets){
  const mixers=[],shade=softShadow();
  const green=new T.MeshStandardMaterial({color:0x397866,roughness:.94});
  for(const {id,name} of petCatalog){
    const {u,v,scale,angle,tint}=stalls[id];
    room.add(tint,u,11.625,1.91,2.88,2.15,.04);
    const cat=id==='Maodie',height=cat ? .35 : .13,top=.85+height;
    const bed=new T.Mesh(new RoundedBoxGeometry(2.32,height,1.22,3,.06),green);
    bed.position.set(...room.at(u,10.975,.85+height/2));
    room.g.add(bed);
    if(shade){
      const shadow=new T.Mesh(new T.PlaneGeometry(1.1,cat?1:.65),shade);
      shadow.rotation.x=-Math.PI/2;
      shadow.position.set(...room.at(u,cat?10.95:v,top+.003));
      room.g.add(shadow);
    }
    nameplate(room,u,name);
    const asset=pets?.[id];
    if(!asset)continue;
    const actor=asset.scene;
    actor.name='PetDisplay_'+id;
    actor.position.set(...room.at(u,v,top));
    actor.rotation.y=Math.PI+angle;
    actor.scale.setScalar(scale);
    actor.traverse(part=>{
      if(!part.isSkinnedMesh)return;
      // A little indirect fill under the lodge roof, using each pet's own
      // albedo so the dark pupils and fur remain dark.
      const m=part.material;
      m.emissive.copy(m.color);m.emissiveMap=m.map;m.emissiveIntensity=.4;
      part.receiveShadow=true;
    });
    room.g.add(actor);
    const mixer=new T.AnimationMixer(actor);
    mixer.clipAction(asset.animations.find(clip=>clip.name==='Idle')).play();
    mixer.update(0);
    mixers.push(mixer);
  }
  return (near,dt)=>{
    for(const mixer of mixers){
      mixer.getRoot().visible=near;
      if(near&&dt>0)mixer.update(dt);
    }
  };
}
