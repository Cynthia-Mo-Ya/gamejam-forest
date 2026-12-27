import {readPackedScene} from './packed-scene.ts';
import sceneUrl from '@scene/metadata-url';
import geometryUrl from '@scene/geometry-url';

export const readScene = () => readPackedScene(sceneUrl, geometryUrl);
