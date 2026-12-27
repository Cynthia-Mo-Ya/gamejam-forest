import {actorFace} from '../../play/opening/expressions.ts';
import {loadAssets} from '../../play/assets.ts';
import {createSim} from '../../packages/simulation/sim.ts';
import {initRenderer} from '../../play/runtime/renderer.ts';
import {makeWorld} from '../../play/world.ts';
import {bindFace} from '../../play/render/actors/portrait.ts';
import {loadFaceArt} from '../../play/studio/face-art.ts';
import {faceAssets} from '../../play/data/face-assets.ts';
import {gameLayout} from '../../packages/world/game-layout.ts';
import {initPhysics} from '../../play/runtime/engines.ts';
import {characterSkin} from '../../play/render/model.ts';
import {random} from '../../play/render/random.ts';
import {direct} from '../../play/opening/takes.ts';
import {createWordmark} from '../../play/opening/wordmark.ts';
const title=new Image();title.src='./assets/cover/title.jpg';await title.decode();
const view=document.querySelector('canvas')!;
Math.random=random(27271);
const [assets,art,World]=await Promise.all([loadAssets(),loadFaceArt(faceAssets),initPhysics()]);
const {layout,doudou}=assets;
const paper=new Image();paper.src='./assets/paper-map.png';await paper.decode();
const sim=createSim(gameLayout(layout),undefined,Math.random,World),s=sim.state;
const renderer=await initRenderer(view,'webgl');
const draw=await makeWorld(renderer,sim,assets,{paperArt:paper,faceArt:art});
draw.filmSize(innerWidth);
const paint=bindFace(characterSkin(doudou.scene),document.createElement('canvas'));
const face=actorFace(s,art,paint);
const final=document.createElement('canvas'),ctx=final.getContext('2d',{alpha:false})!;
final.width=view.width;final.height=view.height;
const lens=direct({s,face,wordmark:createWordmark(title)});
async function shoot(t:number,fps:number,first:boolean,full:boolean){
  if(first)face();
  const dt=1/fps;
  const warm=full&&!first?0:3;
  for(let i=warm;i>=0;i--){
    const controls=lens.before(t);
    draw.take(s,dt,controls,t,lens);
  }
  ctx.drawImage(view,0,0);
  ctx.save();ctx.scale(final.width/1600,final.height/900);lens.overlay(ctx);ctx.restore();
  const {calls,triangles}=renderer.info.render;
  return {url:final.toDataURL('image/jpeg',full?.973:.92),stats:{calls,triangles}};
}
Object.assign(window,{shoot,ready:true});
