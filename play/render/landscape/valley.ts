import type {Valley} from '../../data/valley.ts';
import type {Ground} from '../../../packages/core/geography.ts';
import type {Point} from '../../../packages/core/math.ts';
import type {TerrainGrid} from '../../runtime/loading-steps.ts';
import {glRenderer,nodeRenderer,type Renderer} from '../../runtime/renderer.ts';
import {rootGrid} from './root-grid.ts';
import {touchScreen} from '../../runtime/viewport.ts';
import {staged} from '../../runtime/loading-steps.ts';
import {effects} from '../../gpu/effects.ts';
import type {Openings} from './terrain-visibility.ts';
import {groundMesh} from './ground-mesh.ts';
import {meadow} from './meadow.ts';
import {understory} from '../forest/understory.ts';
import {summerSky, weathering, river} from './weather.ts';
import {riverbed} from './riverbed.ts';
import {field} from './terrain-sample.ts';
import {den} from './den.ts';
import {guardrails} from './guardrails.js';
import {alpine} from '../forest/alpine.ts';
import {cliffs} from './cliffs.ts';
import {rockVisibility} from './rock-visibility.ts';
import {sunlitView} from '../sun-shadow.ts';
import * as T from '../../vendor/three.module.min.js';

const {cos,sin}=Math;

export const sunlitValley=staged(function*(scene:T.Scene,layout:Valley,names:Record<string,T.Object3D>,
    ground:Ground,renderer:Renderer,grain:T.Texture=weathering(),grid?:TerrainGrid){
  const mobile=touchScreen();
  const sky=summerSky(scene);
  yield;
  const water=names.River_Water?riverbed(scene,layout,grain,mobile):null;
  yield;
  const current=river(scene,layout,names.River_Water,water);
  scene.fog=new T.FogExp2(0xf9e0c4,.0075);
  if(effects)scene.fogNode=effects.atmosphere(scene.fog);
  const sun=new T.DirectionalLight(0xffdda3,3.94);
  scene.add(new T.HemisphereLight(0xd1e5ff,0xffb968,1.03),sun,sun.target);
  renderer.shadowMap.enabled=true;
  renderer.shadowMap.type=T.PCFShadowMap;
  sun.castShadow=true;
  const rim=new T.DirectionalLight(0xffeed3,.29);
  rim.position.set(24,18,46);scene.add(rim);
  const shadow=sun.shadow;
  const resolution=mobile?1024:glRenderer(renderer)?Math.min(renderer.capabilities?.maxTextureSize||4096,4096):4096;
  const extent=mobile?26:43;
  shadow.mapSize.set(resolution,resolution);
  Object.assign(shadow.camera,{near:1,far:162,left:-extent,right:extent,top:extent,bottom:-extent});
  shadow.camera.updateProjectionMatrix();
  shadow.bias=-.00018;shadow.normalBias=mobile?.036:.021;
  for(const [name,o] of Object.entries(names)){
    if(!(o instanceof T.Mesh))continue;
    if(/^(Ridge_|Roads_Outer|Foliage_Hedges|Grass_|Flowers_|Wildflowers|Understory)/.test(name))o.visible=false;
    if(/^(Building_|Bridge_|Detail_|Den_|Home_|Claw_|Vehicle_|Hive_|Market_|Road_)/.test(name))o.castShadow=true;
    o.receiveShadow=true;
  }
  const roots=rootGrid(layout),sample=field(layout,ground,roots);
  const terrain=names.Terrain_Valley;
  if(!(terrain instanceof T.Mesh))throw new Error('场景缺少林场地形');
  const {visibleGround,surface}=yield* groundMesh(terrain,sample,grain,mobile,water,layout,grid);
  yield;
  const walls=cliffs(scene,grain,mobile,layout,surface);
  const prepareRocks=rockVisibility(walls,scene.getObjectByName('River_Cobbles'));
  if(layout.nodes.D&&grain)den(scene,layout,names,ground,grain,mobile);
  yield;
  understory(scene,layout,sample,mobile);
  yield;
  const sway=meadow(scene,sample,mobile,layout);
  guardrails(scene,layout,ground);
  yield;
  const wildflowers=alpine(scene,layout,ground,roots);
  let density=1,lead=7;
  function light(camera:T.PerspectiveCamera,state:Point&{yaw:number;wading?:number},t=0){
    sky.position.copy(camera.position);
    const sx=Math.round((state.x-96+cos(state.yaw)*lead)*2)/2;
    const sz=Math.round((state.y-64+sin(state.yaw)*lead)*2)/2;
    const sy=Math.round(ground(state.x,state.y)*2)/2;
    sun.position.set(sx-41,sy+49,sz+32);sun.target.position.set(sx,sy,sz);
    sway(camera,t,density,state);wildflowers(camera);current(t,state);
  }
  light.prefetch=sway.prefetch;
  light.finishPrefetch=sway.finishPrefetch;
  light.render=sunlitView(renderer,scene,sun);
  light.prepareView=(camera:T.PerspectiveCamera,reflection=false,openings:Openings=null)=>{
    visibleGround(camera,reflection,openings);
    const cast=!reflection&&(shadow.autoUpdate||shadow.needsUpdate);
    prepareRocks(camera,cast?shadow.getFrustum():null,openings);
    sway.prepareView(openings);
  };
  light.setQuality=(quality:{grass:number;shadow:number},closeUp=false)=>{
    density=quality.grass;
    // Frame the actors instead of looking ahead along the gameplay path.
    // A tighter frustum keeps contact detail even on a 512px shadow map.
    const wasCloseUp=lead===0;
    lead=closeUp?0:7;
    const radius=closeUp?10:extent;
    if(closeUp!==wasCloseUp){
      Object.assign(shadow.camera,{left:-radius,right:radius,top:radius,bottom:-radius});
      shadow.camera.updateProjectionMatrix();
      shadow.needsUpdate=true;
    }
    // The phone film borrows the prepared gameplay world. Resizing a TSL
    // shadow twice discards all of the cabin's bind groups at both cuts.
    // Reuse its 512/1024 target with the tighter camera and sparse grass.
    if(closeUp&&nodeRenderer(renderer))return;
    const size=Math.min(quality.shadow,resolution);
    if(shadow.mapSize.x===size)return;
    shadow.mapSize.set(size,size);
    if(nodeRenderer(renderer)){
      // Invalidate all TSL bind groups that sample this light, including
      // those for the mirror. Resizing just the target keeps stale views.
      sun.dispose();
      shadow.map=null;
      shadow.needsUpdate=true;
    }else{
      shadow.map?.dispose();
      shadow.map=null;
    }
  };
  return light;
});
