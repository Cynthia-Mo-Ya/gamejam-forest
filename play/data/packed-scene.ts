import type {PackedScene} from './scene-types.ts';
// Both HTTP entry points read the same scene format. Keep this module free
// of Three so a source client can reuse a player build's cached geometry.
import {unpackResponse} from './unpack.ts';

async function read(url:string) {
  const response = await fetch(url);
  if (!response.ok) throw Error('Cannot load ' + url);
  return response;
}

export const readJson = <T>(url:string):Promise<T> => read(url).then(r => r.json());

export function readPackedScene(sceneUrl:string, geometryUrl:string) {
  return Promise.all([
    readJson<PackedScene>(sceneUrl),
    read(geometryUrl).then(unpackResponse),
  ]);
}
