// Both HTTP entry points read the same scene format. Keep this module free
// of Three so a source client can reuse a player build's cached geometry.
import {unpackResponse} from './unpack.mjs';

async function read(url) {
  const response = await fetch(url);
  if (!response.ok) throw Error('Cannot load ' + url);
  return response;
}

export const readJson = url => read(url).then(r => r.json());

export function readPackedScene(sceneUrl, geometryUrl) {
  return Promise.all([
    readJson(sceneUrl),
    read(geometryUrl).then(unpackResponse),
  ]);
}
