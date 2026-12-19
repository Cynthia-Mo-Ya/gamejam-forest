import {equippedItem} from './market.js';
import * as T from './vendor/three.module.min.js';
import {copySkin} from './copy-skin.js';
import {pet} from './props.js';

// In-world price cards stay anchored on the items, including the four vehicles.
// Only the item under consideration gets a full description in the HUD.
export function priceCards(scene,offers,ground){
  const marker=new T.Vector3(),dir=new T.Vector3();
  const cards=offers.map(item=>{
    const image=document.createElement('canvas');
    image.width=512;image.height=146;
    const ctx=image.getContext('2d');
    const texture=new T.CanvasTexture(image);
    texture.colorSpace=T.SRGBColorSpace;
    const face=new T.SpriteMaterial({map:texture,transparent:true,depthWrite:false});
    const card=new T.Sprite(face);
    card.name='Price_'+item.key;
    card.position.set(item.x-96,ground(item.x,item.y)+item.h,item.y-64);
    scene.add(card);
    let last='';
    return (s,camera)=>{
      card.visible=item.shop===s.shop;
      if(!card.visible)return;
      const active=s.offer===item;
      const owns=s.owned[item.shop]?.includes(item.id);
      const suffix=typeof item.price==='string'?item.price:owns?(equippedItem(s,item)?'使用中':'已拥有'):item.price+' 金';
      const key=active+suffix;
      if(last!==key){
        last=key;
        ctx.clearRect(0,0,512,146);
        ctx.beginPath();ctx.roundRect(4,4,504,116,16);
        ctx.fillStyle=active?'#fce2a2':'#17372ffd';ctx.fill();
        ctx.strokeStyle=active?'#9c5a24':'#efc57d';ctx.lineWidth=6;ctx.stroke();
        ctx.beginPath();ctx.moveTo(237,118);ctx.lineTo(256,145);ctx.lineTo(275,118);ctx.fill();
        ctx.textBaseline='middle';ctx.textAlign='center';
        ctx.fillStyle=active?'#14392f':'#fff3da';ctx.font='bold 48px Microsoft YaHei, sans-serif';
        ctx.fillText(item.name,147,65,251);
        ctx.fillStyle=active?'#813911':'#ffd47b';ctx.font='bold 42px Microsoft YaHei, sans-serif';
        ctx.fillText(suffix,389,65,196);texture.needsUpdate=true;
      }
      dir.copy(card.position).sub(camera.position);
      const size=Math.min(item.shop==='L'?1.54:2.18,dir.length()*.46);
      card.scale.set(size,size*146/512,1);
      if(dir.dot(camera.getWorldDirection(marker))<0)card.visible=false;
    };
  });
  return (s,camera)=>{for(const update of cards)update(s,camera)};
}

export function companion(id,pets){
  if(!pets?.[id])return pet(id);
  const {scene,animations}=pets[id],root=copySkin(scene);
  root.scale.setScalar(1.46);
  const mixer=new T.AnimationMixer(root);
  const idle=animations.find(c=>c.name==='Idle');
  if(idle)mixer.clipAction(idle).play();
  root.userData.tick=dt=>mixer.update(dt);
  return root;
}
