import {gunzipSync} from 'fflate';

export async function unpack(source){
  if(typeof DecompressionStream==='undefined')return gunzipSync(source);
  const stream=new Blob([source]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}
