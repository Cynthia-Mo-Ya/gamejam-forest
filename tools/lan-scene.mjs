import {readPackedScene} from './packed-scene.mjs';
import sceneUrl from '../.work/package-stage/scene.json';
import geometryUrl from '../.work/package-stage/geometry.bin';

export const readScene = () => readPackedScene(sceneUrl, geometryUrl);
