// Only the probe process redirects log-physics' World. Never change the
// browser bundle, the game sources or the vendor module's prototype.
import {registerHooks} from 'node:module';
const target=new URL('../../play/physics/log-physics.js',import.meta.url).href;
const module=process.env.PHYSICS_PROFILE==='game'?'./game-world.mjs':'./rapier-world.mjs';
registerHooks({
  resolve(name,context,next){
    if(name==='./cannon-fallback.js'&&context.parentURL===target){
      return {shortCircuit:true,url:new URL(module,import.meta.url).href};
    }
    return next(name,context);
  }
});
