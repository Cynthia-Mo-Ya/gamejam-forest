import {WebGPURenderer} from '../vendor/three.webgpu.min.js';
import * as characters from './characters.js';
import * as rocks from './rocks.js';
import * as river from './river.js';
import * as details from './details.js';
import * as scenery from './scenery.js';
import {setLibrary} from './materials.js';
import {useEffects} from './effects.js';

export async function createRenderer(options){
  const renderer=new WebGPURenderer(options);
  try{
    await renderer.init();
  }catch(error){
    renderer.dispose();
    throw error;
  }
  if(!renderer.backend.isWebGPUBackend&&!options.forceWebGL){
    renderer.dispose();
    return null;
  }
  setLibrary(renderer.library);
  useEffects({...characters,...scenery,...river,...rocks,...details,notch:details.createNotch()});
  return renderer;
}
