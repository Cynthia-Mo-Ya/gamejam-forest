import * as T from './vendor/three.module.min.js';
import {petCatalog,petSize} from './pet-catalog.mjs';

// Shared with the upholstery. Keep the full idle pose below each card.
// The bird's idle animation already includes its hovering height.
export const petStalls={
  Woodpecker:{u: 4.5,v:11.13,scale:1.26,angle: .37,seat:.74,hover:.27},
  Maodie:    {u: 1.5,v:10.97,scale:1.75,angle: .57,seat:.93},
  Raccoon:   {u:-1.5,v:10.91,scale:1.42,angle:-.50,seat:.74},
  Naiwa:     {u:-4.5,v:11.03,scale:1.56,angle:-.37,seat:.74}
};

export function petDisplay(room,pets){
  const mixers=[];
  for(const {id} of petCatalog){
    const {u,v,scale,angle,seat,hover=0}=petStalls[id];
    const asset=pets?.[id];
    if(!asset)continue;
    const actor=asset.scene,size=petSize(id);
    actor.name='PetDisplay_'+id;
    actor.position.set(...room.at(u,v,seat-hover*size));
    actor.rotation.y=Math.PI+angle;
    actor.scale.setScalar(scale*size);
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
