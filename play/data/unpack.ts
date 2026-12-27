import {gunzipSync} from 'fflate';

async function inflate(stream:ReadableStream<Uint8Array<ArrayBuffer>>){
  const data=stream.pipeThrough(new DecompressionStream('gzip'));
  return new Uint8Array(await new Response(data).arrayBuffer());
}

// HTTP clients can decode the geometry while the rest is in transit.
export async function unpackResponse(response:Response){
  if(response.body&&typeof DecompressionStream!=='undefined')return inflate(response.body);
  return unpack(new Uint8Array(await response.arrayBuffer()));
}

export async function unpack(source:Uint8Array<ArrayBuffer>){
  if(typeof DecompressionStream==='undefined')return gunzipSync(source);
  // The offline bundle already owns the compressed bytes. Enqueue that
  // immutable view without making another Blob copy of the whole archive.
  return inflate(new ReadableStream({start(controller){
    controller.enqueue(source);
    controller.close();
  }}));
}
