import {glRenderer,type Renderer} from '../../runtime/renderer.ts';
import type {GameAssets} from '../../data/scene-types.ts';
import type {ShopRoom} from './shop-kit.ts';
import * as T from '../../vendor/three.module.min.js';
import {petCatalog,petSize} from '../../../packages/gameplay/pet-catalog.ts';

// Shared with the upholstery. Keep the full idle pose below each card.
// The bird's idle animation already includes its hovering height.
export const petStalls:Record<string,{u:number;v:number;scale:number;angle:number;seat:number;hover?:number}>={
  Woodpecker:{u: 4.5,v:11.13,scale:1.26,angle: .37,seat:.74,hover:.27},
  Maodie:    {u: 1.5,v:10.97,scale:1.75,angle: .57,seat:.93},
  Raccoon:   {u:-1.5,v:10.91,scale:1.42,angle:-.50,seat:.74},
  Naiwa:     {u:-4.5,v:11.03,scale:1.56,angle:-.37,seat:.74}
};

export function petDisplay(room:ShopRoom,pets:GameAssets['pets']){
  const mixers:{actor:T.Object3D;mixer:T.AnimationMixer}[]=[],maps=new Set<T.Texture>(),geometries=new Set<T.BufferGeometry>();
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
      if(!(part instanceof T.SkinnedMesh))return;
      if(!(part.material instanceof T.MeshStandardMaterial))throw Error('伙伴缺少标准材质 '+id);
      // A little indirect fill under the lodge roof, using each pet's own
      // albedo so the dark pupils and fur remain dark.
      const m=part.material;
      m.emissive.copy(m.color);m.emissiveMap=m.map;m.emissiveIntensity=.4;
      if(m.map)maps.add(m.map);
      geometries.add(part.geometry);
      part.receiveShadow=true;
    });
    room.g.add(actor);
    const mixer=new T.AnimationMixer(actor);
    const idle=asset.animations.find(clip=>clip.name==='Idle');
    if(!idle)throw Error('伙伴缺少待机动作 '+id);
    mixer.clipAction(idle).play();
    mixer.update(0);
    mixers.push({actor,mixer});
  }
  let proxy:T.Mesh|undefined;
  return (distance2:number,dt:number,renderer:Renderer|undefined,range:number)=>{
    const near=distance2<24*24;
    if(proxy){proxy.removeFromParent();proxy.dispose();proxy=undefined}
    // Stagger maps at 8 m intervals before the shop appears. Its occupants
    // stay hidden for another 12 m, enough to upload one mesh per frame.
    if(near&&(maps.size||geometries.size)){
      maps.clear();geometries.clear();
    }else if(!near&&renderer){
      if(maps.size&&distance2<(range+8*maps.size)**2){
        const map=maps.values().next().value!;
        renderer.initTexture(map);
        maps.delete(map);
      }
      if(room.g.visible&&glRenderer(renderer)&&geometries.size){
        // WebGL uploads geometry before selecting visible materials. An
        // empty material list keeps this unskinned proxy out of every draw.
        const geometry=geometries.values().next().value!;
        geometries.delete(geometry);
        proxy=new T.Mesh(geometry,[]);
        proxy.frustumCulled=false;
        room.g.add(proxy);
      }
    }
    for(const {mixer,actor} of mixers){
      actor.visible=near;
      if(near&&dt>0)mixer.update(dt);
    }
  };
}
