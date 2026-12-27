import type {Shop} from './shop-models.ts';
import type {Valley} from '../../data/valley.ts';
import type {Ground} from '../../../packages/core/geography.ts';
import type {GameAssets} from '../../data/scene-types.ts';
import type {Skin} from '../model.ts';
import type {Renderer} from '../../runtime/renderer.ts';
import {staged} from '../../runtime/loading-steps.ts';
import * as T from '../../vendor/three.module.min.js';
import {nameboard} from '../landscape/landmark-sign.js';
import {shopRoom} from './shop-kit.ts';
import {shopFloor} from './shop-floor.ts';
import {shopDetails} from './shop-details.ts';
import {toolShop} from './tool-decor.ts';
import {garageShop} from './garage-decor.ts';
import {denimShop} from './denim-decor.ts';
import {createRoulette} from './roulette.ts';
import {prizeShop} from './prize-decor.ts';
import {petShop} from './pet-decor.ts';
import {petDisplay} from './pet-display.ts';

// Share a single fill light between the displays.
type ShopKey=Shop['kind'];
type RoomView={
  group:T.Group;sign:T.Object3D;tools:T.Object3D|undefined;updatePets:ReturnType<typeof petDisplay>|null;
  intensity:number;range:number;light:T.Vector3;
};
const lights:[ShopKey,number,number][]=[
  ['tools',8.56,18],['garage',6.8,52],['denim',8.16,14],['pets',7.9,16],['prize',9.04,6]
];

export const dressShops=staged(function*(scene:T.Scene,layout:Valley,ground:Ground,pets:GameAssets['pets'],
                                      toolModels:T.Object3D,body:Skin){
  const rooms:RoomView[]=[];
  let wheel:ReturnType<typeof createRoulette>|undefined;
  for(const [kind,lightDepth,intensity] of lights){
    const r=shopRoom(layout,kind,ground);
    const open=kind==='garage';
    switch(kind){
      case 'tools':toolShop(r,toolModels);break;
      case 'garage':garageShop(r,layout);break;
      case 'denim':denimShop(r,body);break;
      case 'pets':petShop(r);break;
      case 'prize':prizeShop(r);break;
    }
    if(!open)shopDetails(r);
    shopFloor(r,layout);
    const group=r.finish();
    // Keep the fascia legible from the road, even beyond the room's draw distance.
    const sign=open?nameboard(kind,r.title,6.32,1.54):nameboard(kind,r.title,r.title.length===3?3.22:3.83,.8);
    sign.rotation.y=r.front;
    sign.position.set(...(open?r.at(0,.02,6.95):r.at(0,-1.64,3.15)));
    scene.add(sign);
    if(kind==='prize'){
      wheel=createRoulette(r);
      // Bank the bowl slightly toward the aisle. Even at the logger's eye
      // height the near rail stays below the pocket floors in the sightline.
      wheel.root.rotation.z=.117;
      wheel.root.position.y+=.045;
      const base=new T.Mesh(new T.CylinderGeometry(1.403,1.403,.216,64),
        new T.MeshLambertMaterial({color:0x56271f}));
      base.position.y=-.108;
      wheel.root.add(base);
      group.add(wheel.root);
    }
    // Preserve the original skinning, eyes, and idle clips outside static batches.
    const updatePets=kind==='pets'?petDisplay(r,pets):null;
    const tools=group.getObjectByName('WallTools');
    rooms.push({group,sign,tools,updatePets,intensity,range:open?78:36,
      light:new T.Vector3(...r.at(0,lightDepth,open?4.85:2.44))});
    scene.add(group);
    yield;
  }
  let key=new T.PointLight(0xffe7ca,0,14,2);scene.add(key);
  function update(camera:T.Camera,dt=0,renderer?:Renderer,film=false){
    key.intensity=0;
    for(const {group,sign,tools,updatePets,intensity,range,light} of rooms){
      const d2=camera.position.distanceToSquared(group.userData.anchor);
      group.visible=d2<range*range;
      sign.visible=d2<96*96;
      if(tools)tools.visible=d2<24*24;
      if(updatePets)updatePets(d2,dt,renderer,range);
      if(d2<18*18){
        key.position.copy(light);
        key.intensity=intensity*T.MathUtils.smoothstep(18-Math.sqrt(d2),0,7);
      }
    }
    // The film supplies its own point light. Away from shops keep the
    // existing single-light shader variants compiled during world loading.
    key.visible=!film||key.intensity>0;
  }
  // A TSL light node is keyed by the light's identity. Keep it across
  // the opening and the return to the mirror, even when the colour changes.
  // A shop in frame can still supply its independent local fill.
  update.borrowLight=()=>{
    const lamp=key;
    key=lamp.clone();
    key.visible=false;
    scene.add(key);
    return {lamp,restore(){
      lamp.color.copy(key.color);
      lamp.distance=key.distance;
      lamp.decay=key.decay;
      lamp.intensity=key.intensity;
      lamp.position.copy(key.position);
      key.removeFromParent();
      key.dispose();
      key=lamp;
    }};
  };
  update.wheel=wheel;
  return update;
});
