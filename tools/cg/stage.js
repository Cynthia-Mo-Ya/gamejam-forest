import {expressions} from './expressions.js';
import * as T from '../../play/vendor/three.module.min.js';
import {loadAssets} from '../../play/assets.js';
import {createSim} from '../../play/sim.js';
import {initRenderer} from '../../play/renderer.js';
import {makeWorld} from '../../play/world.js';
import {bindFace} from '../../play/portrait.js';
import {loadFaceArt} from '../../play/face-art.js';
import {faceAssets} from '../../play/face-assets.mjs';
import {defaults} from '../../play/face-config.js';
import {riverStones} from '../../play/riverbed.js';
import {direct} from './takes.js';
const view=document.querySelector('canvas');
let seed=27271;
Math.random=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296);
const [{layout,model,vehicles,bear,doudou,pets,tools},art]=await Promise.all([loadAssets(),loadFaceArt(faceAssets)]);
const acting=expressions(art);
const paper=new Image();paper.src='./assets/paper-map.png';await paper.decode();layout.paperArt=paper;
layout.stones=riverStones(model.getObjectByName('River_Water'),layout);
const sim=createSim(layout),s=sim.state;
const renderer=await initRenderer(view,'webgl');
const draw=await makeWorld(renderer,sim.layout,model,s,vehicles,bear,doudou,pets,tools,()=>{},sim.canWalk,art);
const paint=bindFace(doudou.scene.getObjectByName('DoudouBody'),document.createElement('canvas'));
let key;
function face(eyes=4,mouth=3,skin='#ffbf26'){
  const k=[eyes,mouth,skin].join('/');
  if(k===key)return;
  key=k;
  s.characterColor=paint({...defaults(),eyes,mouth,skin},acting);
}
const final=document.createElement('canvas'),ctx=final.getContext('2d',{alpha:false});
final.width=view.width;final.height=view.height;
const lens=direct({sim,s,layout,face,art,vehicles,ctx,T});
let stage;
window.frameCamera=world=>{stage=world;lens.camera(world)};
window.framePose=()=>lens.pose(stage);
window.shoot=async(t,fps,first,full)=>{
  if(first)face();
  const dt=1/fps;
  const warm=full&&!first?0:3;
  for(let i=warm;i>=0;i--){
    const controls=lens.before(t,dt,i);
    draw(dt,controls??{},t);
  }
  ctx.drawImage(view,0,0);
  ctx.save();ctx.scale(final.width/1600,final.height/900);lens.overlay(ctx);ctx.restore();
  const {calls,triangles}=stage.renderer.info.render;
  return {url:final.toDataURL('image/jpeg',full?.973:.92),stats:{calls,triangles}};
};
window.ready=true;
