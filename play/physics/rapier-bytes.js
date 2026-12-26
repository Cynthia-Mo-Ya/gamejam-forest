// Replaced with an embedded gzip payload by tools/bundle.mjs.
export async function rapierBytes(){
  const response=await fetch('./play/vendor/rapier.wasm');
  if(!response.ok)throw Error('Rapier WASM '+response.status);
  return response.arrayBuffer();
}
