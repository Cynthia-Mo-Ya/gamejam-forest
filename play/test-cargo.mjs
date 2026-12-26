import {timber} from '../packages/gameplay/harvest.ts';
import {decks,scooterRack,truckBase,truckPitch} from '../packages/gameplay/tailgate.js';

// Fixture for route and impact tests. Harvest isolated trees, then use
// real shoulder bodies and gravity to drop a layer onto its supports.
// No writes to the cargo list, no game clock or pursuit advancement.
export function preloadLayer(sim,layout,layer,settle=1){
  const {state:s,physics}=sim,t=s.truck;
  const saved={driving:s.driving,yaw:s.yaw,pitch:s.pitch,skating:s.skating};
  const yaw=t.yaw-(t.ride===6?t.bend||0:0),pitch=truckPitch(layout,t);
  const c=Math.cos(yaw),v=Math.sin(yaw);
  const tick=seconds=>{for(let n=0;n<Math.round(seconds*30);n++)physics.tick(1/30,{})};
  Object.assign(s,{driving:true,yaw,pitch:0,skating:false});
  try{
    const logs=layer.map(({kind='birch',radius=.25})=>{
      const i=s.cargo.length+s.drops.length,wood=timber[kind];
      physics.fell({x:-20-i*5,y:70,index:i,wood,kind,scale:radius/wood.radius});
      return s.drops.at(-1);
    });
    tick(2.5);
    // The scooter's centreline is occupied by the saddle. Default to its
    // right rack, keeping explicit offsets for drop and miss tests.
    const rack=t.ride===3?scooterRack:null;
    layer.forEach(({x=rack?.x??-.62,z=rack?.side??0,height=.05},i)=>{
      const log=logs[i];
      if(!physics.pick(log))throw Error('fixture did not produce a free log');
      const h=(rack?.top??decks[t.ride].top)+log.radius+height;
      const a=x*Math.cos(pitch)-h*Math.sin(pitch);
      physics.moveGrip({x:t.x+a*c-z*v,y:truckBase(layout,t)+h*Math.cos(pitch)+x*Math.sin(pitch),z:t.y+a*v+z*c});
      physics.release();
    });
    tick(settle);
    return logs;
  }finally{Object.assign(s,saved)}
}

export function preload(sim,layout,options={}){
  return preloadLayer(sim,layout,[options],options.settle)[0];
}

// Identical two-tier load for the frame and network benchmarks.
export function preloadSemi(sim){
  const layer=(offsets,height)=>preloadLayer(sim,sim.layout,[-.15,-3.21,-6.29].flatMap(x=>
    offsets.map(z=>({x,z,radius:.275,height}))));
  layer([-.843,-.281,.281,.843],.05);
  layer([-.562,0,.562],.59);
}
