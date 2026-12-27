import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as T from './vendor/three.module.min.js';
import {createSim} from '../packages/simulation/sim.ts';
import {surface} from '../packages/gameplay/travel.ts';
import {den} from './render/landscape/den.ts';

const layout=JSON.parse(readFileSync(new URL('../design/layout.json',import.meta.url)));
const ground=(x,z)=>surface(layout,x,z);
const {x,y}=layout.nodes.D;

test('两侧床头柜挡路，熊窝中央到洞口可通行，洞后石壁仍阻挡',()=>{
  const sim=createSim(layout);
  for(const dx of [-2,2])assert.equal(sim.canWalk(x+dx,y-.4),false);
  for(const dx of [-1,0,1])for(let step=0;step<=32;step++){
    assert.ok(sim.canWalk(x+dx,y+step*.25),'熊窝通道 '+[dx,step*.25]);
  }
  assert.equal(sim.canWalk(x,y-3),false);
});

test('熊窝床铺平放在洞内，灯和杯底落在柜面上，远景不渲染细节',()=>{
  for(const mobile of [false,true]){
    const scene=new T.Scene(),camera=new T.PerspectiveCamera();
    den(scene,layout,{},ground,null,mobile);
    scene.updateMatrixWorld();
    const at=name=>scene.getObjectByName(name).getWorldPosition(new T.Vector3());
    const p=at('Den_Bed'),top=at('Den_Cabinet').y;
    assert.ok(Math.abs(p.y-ground(x,y)-.224)<.001);
    for(const name of ['Den_Cup','Den_Lamp'])assert.equal(at(name).y,top);
    const furniture=scene.getObjectByName('Den_Furniture');
    const bed=scene.getObjectByName('Den_Bed');
    for(const dz of [3,70,3]){
      camera.position.copy(p);camera.position.z+=dz;
      camera.updateMatrixWorld();furniture.update(camera);
      let visible=false;
      scene.traverseVisible(o=>{if(o===bed)visible=true;});
      assert.equal(visible,dz===3);
    }
  }
});
