// In the browser, keep the same number of logs on the bed for every tick.
// No routing, scene render or dropped-load advantage. Geometry and gravity
// come from the game's actual logPhysics and preloadLayer.
import {logPhysics} from '../../packages/physics/log-physics.js';
import {preloadLayer} from '../../play/test-cargo.mjs';

export function fixedLoad(count){
  return measureLoad(count);
}

export function measureLoad(count,PhysicsWorld){
  const layout={width:378,height:176};
  const truck={x:39,y:85,yaw:0,speed:0,ride:count<12?5:6,tailgate:0};
  const s={air:0,x:39,y:85,yaw:0,driving:true,truck,cargo:[],drops:[],bears:[],trees:[]};
  const physics=logPhysics(layout,s,()=>[],()=>{},PhysicsWorld);
  const sim={state:s,physics};
  const xs=count<12?[-.62]:[-.15,-3.21,-6.29];
  const zs=count===1?[0]:count===3?[-.55,0,.55]:[-.843,-.281,.281,.843];
  const layer=(offsets,height)=>preloadLayer(sim,layout,xs.flatMap(x=>
    offsets.map(z=>({x,z,radius:.275,height}))));
  layer(zs,.05);
  if(count===21)layer([-.562,0,.562],.59);
  let i=0,minimum=s.cargo.length;
  function advance(){
    // Smooth straight shuttle on the flat home road.
    s.x=truck.x=39+6*(1-Math.cos(++i*Math.PI/240));
    physics.tick(1/60);
    minimum=Math.min(minimum,s.cargo.length);
  }
  for(let j=0;j<240;j++)advance();
  const blocks=[];
  for(let b=0;b<48;b++){
    const t=performance.now();
    for(let j=0;j<20;j++)advance();
    blocks.push((performance.now()-t)/20);
  }
  blocks.sort((a,b)=>a-b);
  physics.reset();
  return {count,minimum,median:blocks[24],mean:blocks.reduce((a,b)=>a+b)/blocks.length};
}
