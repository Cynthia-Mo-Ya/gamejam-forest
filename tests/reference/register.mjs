// Historical comparison only. No runtime entry point imports this module.
import {registerHooks} from 'node:module';
registerHooks({
  resolve(name,context,next) {
    const result=next(name,context);
    if (result.url.endsWith('/packages/physics/solver.js'))
      return {shortCircuit:true,url:new URL('./world.mjs',import.meta.url).href};
    if (result.url.endsWith('/packages/physics/bodies.ts'))
      return {shortCircuit:true,url:new URL('./cannon-es.min.js',import.meta.url).href};
    return result;
  }
});
