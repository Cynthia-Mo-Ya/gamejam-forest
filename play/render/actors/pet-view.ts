import type {Point} from '../../../packages/core/math.ts';
import type {GameAssets} from '../../data/scene-types.ts';
import type {footShadows} from '../foot-shadow.ts';
import type * as T from 'three';
import {petSize,showCompanion} from '../../../packages/gameplay/pet-catalog.ts';
import {releaseClone,releaseModel} from '../release-view.ts';
import {companion,type PetFrame,type Walk} from './companion.ts';

type Feet=ReturnType<typeof footShadows>;
interface Partner {
  id:string;
  model:NonNullable<ReturnType<typeof companion>>;
  shadow:ReturnType<Feet['create']>;
}

// Each player owns a rig and a contact shadow. Meshes, clips and textures
// stay shared with the shop and with other copies of the same species.
export function createPetView(scene:T.Scene,pets:GameAssets['pets'],feet:Feet,canWalk?:Walk){
  let partner:Partner|null=null;
  function dispose(){
    if(!partner)return;
    releaseClone(partner.model);
    releaseModel(partner.shadow);
    partner=null;
  }
  function update(s:PetFrame,dt:number,viewer?:Point){
    if(partner&&s.pet!==partner.id)dispose();
    const p=s.petPose;
    // Only the local preview can compute a fallback path. Hidden, stale
    // or older packets must never spawn a follower at the observer's feet.
    let visible=showCompanion(s);
    if(visible&&!canWalk){
      visible=!!p&&Number.isFinite(p.x)&&Number.isFinite(p.y)&&
        Number.isFinite(p.yaw)&&Number.isFinite(p.speed)&&
        (!viewer||(p.x-viewer.x)**2+(p.y-viewer.y)**2<80**2);
    }
    if(!visible||!s.pet){
      if(partner?.model.visible){
        partner.model.userData.reset();
        partner.model.visible=partner.shadow.visible=false;
      }
      return;
    }
    if(!partner){
      const model=companion(s.pet,pets,canWalk);
      if(!model)return;
      const shadow=feet.create(.55,.42*petSize(s.pet));
      shadow.name='PartnerContact';
      scene.add(model,shadow);
      partner={id:s.pet,model,shadow};
    }
    const {model,shadow}=partner;
    const pose=model.userData.tick(dt,s,feet.height);
    model.visible=shadow.visible=!!pose;
    if(pose)feet.place(shadow,pose,model,model.position.y);
  }
  return {update,dispose,get model(){return partner?.model??null},get shadow(){return partner?.shadow??null}};
}
