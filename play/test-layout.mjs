import {readFileSync} from 'node:fs';
import {GLTFLoader} from './vendor/GLTFLoader.js';
import {riverStones} from './riverbed.js';

// Use the same river collision geometry as play/main.js. The source map
// contains the channel but the individual cobbles live inside the GLB.
export async function loadValleyLayout(){
  const layout=JSON.parse(readFileSync(new URL('../design/layout.json',import.meta.url)));
  const buf=readFileSync(new URL('../scene/valley.glb',import.meta.url));
  const {scene}=await new GLTFLoader().parseAsync(buf.buffer.slice(buf.byteOffset,buf.byteOffset+buf.byteLength),'');
  layout.stones=riverStones(scene.getObjectByName('River_Water'),layout);
  return layout;
}
