import type {WebGPURendererParameters} from 'three/webgpu';
import {WebGPURenderer} from '../vendor/three.webgpu.min.js';
import * as characters from './characters.ts';
import * as rocks from './rocks.ts';
import * as river from './river.ts';
import * as details from './details.ts';
import * as scenery from './scenery.ts';
import {setLibrary} from './materials.ts';
import {useEffects} from './effects.ts';
import {onSessionEnd} from '../runtime/session.ts';

export async function createRenderer(options:WebGPURendererParameters){
  const renderer=new WebGPURenderer(options);
  try{
    await renderer.init();
  }catch(error){
    renderer.dispose();
    throw error;
  }
  if(!options.forceWebGL&&(!('isWebGPUBackend' in renderer.backend)||!renderer.backend.isWebGPUBackend)){
    renderer.dispose();
    return null;
  }
  setLibrary(renderer.library);
  useEffects({...characters,...scenery,...river,...rocks,...details,notch:details.createNotch()});
  // Embedded retries reuse this document. The next renderer may be
  // classic WebGL, which cannot compile a previous world's node materials.
  onSessionEnd(()=>{
    useEffects(null);
    setLibrary(null);
  });
  return renderer;
}
